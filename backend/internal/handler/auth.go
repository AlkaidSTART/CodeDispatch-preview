package handler

import (
	"errors"
	"net/http"
	"net/url"
	"strings"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/repository"
	"codedispatch-preview/internal/service"
	"codedispatch-preview/pkg/response"
	"github.com/gin-gonic/gin"
)

type AuthHandler struct {
	app *service.App
	cfg *config.Config
}

func NewAuthHandler(app *service.App, cfg *config.Config) *AuthHandler {
	return &AuthHandler{app: app, cfg: cfg}
}

func (h *AuthHandler) Start(c *gin.Context) {
	name := strings.ToLower(c.Param("provider"))
	if name != "gitlab" && name != "github" && name != "gitee" {
		response.BadRequest(c, "不支持的代码平台")
		return
	}
	if h.app.Auth() == nil {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "OAuth 登录未配置")
		return
	}
	userID := ""
	if name != "gitlab" {
		if value, ok := c.Get(middleware.UserIDKey); ok {
			userID, _ = value.(string)
		}
		if userID == "" {
			response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "请先使用 GitLab 登录")
			return
		}
	}
	client := h.app.Auth().Client(name)
	if client == nil || !client.Configured() {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "该平台 OAuth 尚未配置")
		return
	}
	target, state, err := h.app.Auth().Start(c.Request.Context(), name, h.callbackURL(name), userID)
	if err != nil {
		response.InternalError(c, "无法开始 OAuth 授权")
		return
	}
	h.setCookie(c, "codedispatch_oauth_state", state, 600)
	if c.Request.Method == http.MethodPost {
		response.OK(c, gin.H{"authorization_url": target})
		return
	}
	c.Redirect(http.StatusFound, target)
}

func (h *AuthHandler) Callback(c *gin.Context) {
	name, state, code := strings.ToLower(c.Param("provider")), c.Query("state"), c.Query("code")
	stateCookie, cookieErr := c.Cookie("codedispatch_oauth_state")
	h.setCookie(c, "codedispatch_oauth_state", "", -1)
	if h.app.Auth() == nil || c.Query("error") != "" || state == "" || code == "" || cookieErr != nil || stateCookie != state {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
		return
	}
	if name == "github" || name == "gitee" {
		session, err := c.Cookie("codedispatch_session")
		if err != nil {
			c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
			return
		}
		currentUser, err := h.app.Auth().Authenticate(c.Request.Context(), session)
		if err != nil {
			c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
			return
		}
		_, _, account, err := h.app.Auth().Complete(c.Request.Context(), name, code, state, h.callbackURL(name), currentUser.ID)
		if err != nil {
			c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
			return
		}
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/settings?connected="+url.QueryEscape(name)+"&account="+url.QueryEscape(account))
		return
	}
	user, session, account, err := h.app.Auth().Complete(c.Request.Context(), name, code, state, h.callbackURL(name), "")
	if err != nil {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
		return
	}
	if session != "" {
		h.setCookie(c, "codedispatch_session", session, 7*24*60*60)
	}
	_ = user
	_ = account
	c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/inbox")
}

func (h *AuthHandler) Me(c *gin.Context) {
	cookie, err := c.Cookie("codedispatch_session")
	if err != nil {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "请先登录")
		return
	}
	user, err := h.app.Auth().Authenticate(c.Request.Context(), cookie)
	if err != nil {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "登录状态已失效")
		return
	}
	linked, err := h.app.Auth().LinkedProviders(c.Request.Context(), user.ID)
	if err != nil {
		response.InternalError(c, "读取平台连接失败")
		return
	}
	response.OK(c, gin.H{"id": user.ID, "username": user.Username, "providers": linked})
}

func (h *AuthHandler) SignOut(c *gin.Context) {
	cookie, _ := c.Cookie("codedispatch_session")
	if h.app.Auth() != nil {
		_ = h.app.Auth().SignOut(c.Request.Context(), cookie)
	}
	h.setCookie(c, "codedispatch_session", "", -1)
	response.OK(c, gin.H{"signed_out": true})
}

func (h *AuthHandler) callbackURL(providerName string) string {
	return strings.TrimRight(h.cfg.Auth.BackendURL, "/") + "/api/v1/auth/" + providerName + "/callback"
}

func (h *AuthHandler) setCookie(c *gin.Context, name, value string, maxAge int) {
	http.SetCookie(c.Writer, &http.Cookie{Name: name, Value: value, Path: "/", MaxAge: maxAge, Secure: h.cfg.Auth.CookieSecure, HttpOnly: true, SameSite: http.SameSiteLaxMode})
}

type ProviderAPI struct{ app *service.App }

func NewProviderAPI(app *service.App) *ProviderAPI { return &ProviderAPI{app: app} }

func (h *ProviderAPI) ImportIssue(c *gin.Context) {
	var req struct {
		Provider    string `json:"provider" binding:"required,oneof=gitlab github gitee"`
		ProjectPath string `json:"project_path" binding:"required"`
		IID         int    `json:"iid" binding:"required,gt=0"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "provider、project_path 和正整数 iid 为必填项")
		return
	}
	item, created, err := h.app.ImportProviderIssue(c.Request.Context(), req.Provider, req.ProjectPath, req.IID)
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先配置并登录 LEGACY_DATA_OWNER_GITLAB_USER_ID 对应账号")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "Issue 导入参数无效")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "Issue 仓库或 Issue 不存在")
		return
	}
	if errors.Is(err, auth.ErrNotConfigured) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "请先连接该平台账号")
		return
	}
	if err != nil {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "平台 API 暂不可用")
		return
	}
	if created {
		response.Created(c, item)
	} else {
		response.OK(c, item)
	}
}

func (h *ProviderAPI) RegisterRepository(c *gin.Context) {
	var req struct {
		Provider    string   `json:"provider" binding:"required,oneof=gitlab github gitee"`
		Kind        string   `json:"kind" binding:"required,oneof=issue business"`
		ProjectPath string   `json:"project_path" binding:"required"`
		Description string   `json:"description"`
		TechStack   []string `json:"tech_stack"`
		AgentImage  string   `json:"agent_image"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "provider、kind 或 project_path 无效")
		return
	}
	repo, err := h.app.RegisterProviderRepository(c.Request.Context(), req.Provider, req.Kind, req.ProjectPath, req.Description, req.TechStack, req.AgentImage)
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先配置并登录 LEGACY_DATA_OWNER_GITLAB_USER_ID 对应账号")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "仓库登记参数无效")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "代码仓库不存在")
		return
	}
	if errors.Is(err, service.ErrConflict) {
		response.Error(c, http.StatusConflict, http.StatusConflict, "该平台仓库已登记")
		return
	}
	if errors.Is(err, auth.ErrNotConfigured) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "请先连接该平台账号")
		return
	}
	if err != nil {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "平台 API 暂不可用")
		return
	}
	response.Created(c, repo)
}

func (h *ProviderAPI) Disconnect(c *gin.Context) {
	if h.app.Auth() == nil {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "OAuth 登录未配置")
		return
	}
	userID, _ := c.Get(middleware.UserIDKey)
	name := strings.ToLower(c.Param("provider"))
	err := h.app.Auth().Disconnect(c.Request.Context(), userID.(string), name)
	if errors.Is(err, auth.ErrNotConfigured) {
		response.BadRequest(c, "该平台不能断开连接")
		return
	}
	if err != nil {
		response.InternalError(c, "断开平台连接失败")
		return
	}
	response.OK(c, gin.H{"disconnected": true})
}

func (h *ProviderAPI) RemoveRepository(c *gin.Context) {
	userID, _ := c.Get(middleware.UserIDKey)
	err := h.app.DeleteRepository(c.Request.Context(), userID.(string), c.Param("repoId"))
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先完成旧 GitLab 数据归属迁移")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "仓库不存在")
		return
	}
	if err != nil {
		response.InternalError(c, "删除仓库登记失败")
		return
	}
	response.OK(c, gin.H{"deleted": true})
}

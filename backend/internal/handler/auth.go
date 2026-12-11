package handler

import (
	"errors"
	"net/http"
	"net/url"
	"strconv"
	"strings"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/provider"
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

type credentialsRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

func (h *AuthHandler) Register(c *gin.Context) {
	if h.app.Auth() == nil {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "账号服务未配置")
		return
	}
	var req credentialsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "请输入用户名和密码")
		return
	}
	user, session, err := h.app.Auth().Register(c.Request.Context(), req.Username, req.Password)
	if err != nil {
		switch {
		case errors.Is(err, auth.ErrInvalidUsername):
			response.BadRequest(c, "用户名需为 3-32 位字母、数字、下划线或连字符，并以字母或数字开头")
		case errors.Is(err, auth.ErrWeakPassword):
			response.BadRequest(c, "密码需为 8-72 个字符")
		case errors.Is(err, auth.ErrUsernameTaken):
			response.Error(c, http.StatusConflict, http.StatusConflict, "用户名已被使用")
		default:
			response.InternalError(c, "创建账号失败")
		}
		return
	}
	h.setCookie(c, "codedispatch_session", session, 7*24*60*60)
	response.Created(c, gin.H{"id": user.ID, "username": user.Username})
}

func (h *AuthHandler) Login(c *gin.Context) {
	if h.app.Auth() == nil {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "账号服务未配置")
		return
	}
	var req credentialsRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "请输入用户名和密码")
		return
	}
	user, session, err := h.app.Auth().Login(c.Request.Context(), req.Username, req.Password)
	if errors.Is(err, auth.ErrInvalidCredentials) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "用户名或密码错误")
		return
	}
	if err != nil {
		response.InternalError(c, "登录失败")
		return
	}
	h.setCookie(c, "codedispatch_session", session, 7*24*60*60)
	response.OK(c, gin.H{"id": user.ID, "username": user.Username})
}

func (h *AuthHandler) Start(c *gin.Context) {
	name := strings.ToLower(c.Param("provider"))
	if !validProvider(name) {
		response.BadRequest(c, "不支持的代码平台")
		return
	}
	if h.app.Auth() == nil {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "账号服务未配置")
		return
	}
	userID, _ := c.Get(middleware.UserIDKey)
	currentUserID, _ := userID.(string)
	if currentUserID == "" {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "请先登录")
		return
	}
	client := h.app.Auth().Client(name)
	if client == nil || !client.Configured() {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "该平台 OAuth 尚未配置")
		return
	}
	target, state, err := h.app.Auth().StartLink(c.Request.Context(), name, h.callbackURL(name), currentUserID)
	if err != nil {
		response.InternalError(c, "无法开始 OAuth 授权")
		return
	}
	h.setCookie(c, "codedispatch_oauth_state", state, 600)
	response.OK(c, gin.H{"authorization_url": target})
}

func (h *AuthHandler) Callback(c *gin.Context) {
	name, state, code := strings.ToLower(c.Param("provider")), c.Query("state"), c.Query("code")
	stateCookie, cookieErr := c.Cookie("codedispatch_oauth_state")
	h.setCookie(c, "codedispatch_oauth_state", "", -1)
	if !validProvider(name) || h.app.Auth() == nil || c.Query("error") != "" || state == "" || code == "" || cookieErr != nil || stateCookie != state {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?oauth=failed")
		return
	}
	session, err := c.Cookie("codedispatch_session")
	if err != nil {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?auth=required")
		return
	}
	currentUser, err := h.app.Auth().Authenticate(c.Request.Context(), session)
	if err != nil {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/login?auth=required")
		return
	}
	account, err := h.app.Auth().CompleteLink(c.Request.Context(), name, code, state, h.callbackURL(name), currentUser.ID)
	if err != nil {
		c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/settings?connect=failed&provider="+url.QueryEscape(name))
		return
	}
	c.Redirect(http.StatusFound, h.cfg.Auth.FrontendURL+"/repos?scan="+url.QueryEscape(name)+"&connected="+url.QueryEscape(name)+"&account="+url.QueryEscape(account))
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

func validProvider(name string) bool {
	return name == "gitlab" || name == "github" || name == "gitee"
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
	if errors.Is(err, auth.ErrReauthorizationRequired) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台授权已过期或失效，请到设置页重新连接平台账号")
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

func (h *ProviderAPI) ListRepositoryCandidates(c *gin.Context) {
	items, err := h.app.ListProviderRepositoryCandidates(c.Request.Context(), c.Query("provider"))
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先配置并登录 LEGACY_DATA_OWNER_GITLAB_USER_ID 对应账号")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "provider 无效")
		return
	}
	if errors.Is(err, auth.ErrReauthorizationRequired) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台授权已过期或失效，请到设置页重新连接平台账号")
		return
	}
	if errors.Is(err, auth.ErrNotConfigured) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "请先连接该平台账号")
		return
	}
	if err != nil {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "扫描平台仓库失败")
		return
	}
	response.OK(c, gin.H{"items": items})
}

func (h *ProviderAPI) ListRepositoryIssues(c *gin.Context) {
	page, err := queryInt(c, "page", 1)
	if err != nil {
		response.BadRequest(c, "page 必须为正整数")
		return
	}
	perPage, err := queryInt(c, "per_page", 20)
	if err != nil {
		response.BadRequest(c, "per_page 必须为 1 到 100 的整数")
		return
	}
	item, err := h.app.ListRepositoryIssues(c.Request.Context(), c.Param("repoId"), page, perPage)
	if respondProviderOperationError(c, err, "读取仓库 Issue 失败", "仓库不存在或未登记为 Issue 来源") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) ListRepositoryPullRequests(c *gin.Context) {
	page, err := queryInt(c, "page", 1)
	if err != nil {
		response.BadRequest(c, "page 必须为正整数")
		return
	}
	perPage, err := queryInt(c, "per_page", 20)
	if err != nil {
		response.BadRequest(c, "per_page 必须为 1 到 100 的整数")
		return
	}
	item, err := h.app.ListRepositoryPullRequests(c.Request.Context(), c.Param("repoId"), page, perPage)
	if respondProviderOperationError(c, err, "读取仓库 PR/MR 失败", "仓库不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) GetRepositoryIssueDetail(c *gin.Context) {
	number, err := strconv.Atoi(c.Param("number"))
	if err != nil || number < 1 {
		response.BadRequest(c, "Issue 编号无效")
		return
	}
	item, err := h.app.GetRepositoryIssueDetail(c.Request.Context(), c.Param("repoId"), number)
	if respondProviderOperationError(c, err, "读取 Issue 详情失败", "仓库或 Issue 不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) GetRepositoryPullRequestDetail(c *gin.Context) {
	number, err := strconv.Atoi(c.Param("number"))
	if err != nil || number < 1 {
		response.BadRequest(c, "PR/MR 编号无效")
		return
	}
	item, err := h.app.GetRepositoryPullRequestDetail(c.Request.Context(), c.Param("repoId"), number)
	if respondProviderOperationError(c, err, "读取 PR/MR 详情失败", "仓库或 PR/MR 不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) GetIssueSourceDetail(c *gin.Context) {
	item, err := h.app.GetIssueSourceDetail(c.Request.Context(), c.Param("issueId"))
	if respondProviderOperationError(c, err, "读取来源 Issue 详情失败", "任务不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) ImportRepositoryIssues(c *gin.Context) {
	var req struct {
		IssueIIDs []int `json:"issue_iids" binding:"required,min=1"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "issue_iids 必须为非空数组")
		return
	}
	item, err := h.app.ImportRepositoryIssues(c.Request.Context(), c.Param("repoId"), req.IssueIIDs)
	if respondProviderOperationError(c, err, "登记仓库 Issue 失败", "仓库不存在、未登记为 Issue 来源或 Issue 不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) GetIssueLabels(c *gin.Context) {
	item, err := h.app.GetIssueLabels(c.Request.Context(), c.Param("issueId"))
	if respondProviderOperationError(c, err, "读取 Issue Labels 失败", "Issue、仓库或平台标签不存在") {
		return
	}
	response.OK(c, item)
}

func (h *ProviderAPI) UpdateIssueLabels(c *gin.Context) {
	var req struct {
		Labels *[]string `json:"labels" binding:"required"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "labels 必须为字符串数组")
		return
	}
	item, err := h.app.UpdateIssueLabels(c.Request.Context(), c.Param("issueId"), *req.Labels)
	if respondProviderOperationError(c, err, "更新 Issue Labels 失败", "Issue、仓库或平台标签不存在") {
		return
	}
	response.OK(c, item)
}

func respondProviderOperationError(c *gin.Context, err error, fallback, notFoundMessage string) bool {
	if err == nil {
		return false
	}
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先完成旧 GitLab 数据归属迁移")
		return true
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "请求参数无效")
		return true
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, notFoundMessage)
		return true
	}
	if errors.Is(err, auth.ErrReauthorizationRequired) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台授权已过期或失效，请到设置页重新连接平台账号")
		return true
	}
	if errors.Is(err, auth.ErrNotConfigured) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "请先连接该平台账号")
		return true
	}
	if errors.Is(err, provider.ErrForbidden) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台权限不足，请重新授权并确认已授予 Issue 写入权限")
		return true
	}
	if errors.Is(err, provider.ErrUnavailable) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "平台 API 暂不可用")
		return true
	}
	response.InternalError(c, fallback)
	return true
}

func (h *ProviderAPI) RegisterRepositoriesBatch(c *gin.Context) {
	var req struct {
		Provider     string `json:"provider" binding:"required,oneof=gitlab github gitee"`
		Repositories []struct {
			ProjectPath string   `json:"project_path" binding:"required"`
			Purposes    []string `json:"purposes" binding:"required,min=1"`
		} `json:"repositories" binding:"required,min=1"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "provider、repositories 和 purposes 无效")
		return
	}
	selections := make([]service.RepositorySelection, len(req.Repositories))
	for i, item := range req.Repositories {
		selections[i] = service.RepositorySelection{ProjectPath: item.ProjectPath, Purposes: item.Purposes}
	}
	result, err := h.app.RegisterProviderRepositories(c.Request.Context(), req.Provider, selections)
	if errors.Is(err, repository.ErrLegacyOwnership) {
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请先配置并登录 LEGACY_DATA_OWNER_GITLAB_USER_ID 对应账号")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "批量登记参数无效")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "所选仓库当前不可访问")
		return
	}
	if errors.Is(err, service.ErrConflict) {
		response.Error(c, http.StatusConflict, http.StatusConflict, "仓库登记冲突，请重新扫描后重试")
		return
	}
	if errors.Is(err, auth.ErrReauthorizationRequired) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台授权已过期或失效，请到设置页重新连接平台账号")
		return
	}
	if errors.Is(err, auth.ErrNotConfigured) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "请先连接该平台账号")
		return
	}
	if err != nil {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "批量登记仓库失败")
		return
	}
	response.OK(c, result)
}

func (h *ProviderAPI) RegisterRepository(c *gin.Context) {
	var req struct {
		Provider    string   `json:"provider" binding:"required,oneof=gitlab github gitee"`
		Kind        string   `json:"kind" binding:"required,oneof=issue business"`
		Purposes    []string `json:"purposes"`
		ProjectPath string   `json:"project_path" binding:"required"`
		Description string   `json:"description"`
		TechStack   []string `json:"tech_stack"`
		AgentImage  string   `json:"agent_image"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "provider、kind 或 project_path 无效")
		return
	}
	repo, err := h.app.RegisterProviderRepository(c.Request.Context(), req.Provider, req.Kind, req.ProjectPath, req.Description, req.TechStack, req.AgentImage, req.Purposes...)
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
	if errors.Is(err, auth.ErrReauthorizationRequired) {
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "平台授权已过期或失效，请到设置页重新连接平台账号")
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
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "账号服务未配置")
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

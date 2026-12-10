package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/service"
	"codedispatch-preview/pkg/response"

	"github.com/gin-gonic/gin"
)

type APIHandler struct{ app *service.App }

func NewAPIHandler(app *service.App) *APIHandler { return &APIHandler{app: app} }

func (h *APIHandler) Inbox(c *gin.Context) {
	data, err := h.app.InboxSummary(c.Request.Context())
	if err != nil {
		response.InternalError(c, "读取待办数据失败")
		return
	}
	response.OK(c, data)
}

func (h *APIHandler) ListIssues(c *gin.Context) {
	limit, err := queryInt(c, "limit", 50)
	if err != nil {
		response.BadRequest(c, "limit 必须为 1 到 100 的整数")
		return
	}
	offset, err := queryInt(c, "offset", 0)
	if err != nil {
		response.BadRequest(c, "offset 必须为非负整数")
		return
	}
	items, err := h.app.ListIssuePlans(c.Request.Context(), strings.TrimSpace(c.Query("status")), limit, offset)
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "筛选状态、limit 或 offset 无效")
		return
	}
	if err != nil {
		response.InternalError(c, "读取任务列表失败")
		return
	}
	response.OK(c, gin.H{"items": items, "limit": limit, "offset": offset})
}

func (h *APIHandler) GetIssue(c *gin.Context) {
	item, err := h.app.GetIssuePlan(c.Request.Context(), c.Param("issueId"))
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "任务不存在")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "issueId 无效")
		return
	}
	if err != nil {
		response.InternalError(c, "读取任务详情失败")
		return
	}
	response.OK(c, item)
}

type importIssueRequest struct {
	ProjectPath string `json:"project_path" binding:"required"`
	IID         int    `json:"iid" binding:"required,gt=0"`
}

func (h *APIHandler) ImportIssue(c *gin.Context) {
	var req importIssueRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "project_path 和正整数 iid 为必填项")
		return
	}
	item, created, err := h.app.ImportIssue(c.Request.Context(), req.ProjectPath, req.IID)
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "project_path 或 iid 无效")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "Issue 仓库或 GitLab Issue 不存在")
		return
	}
	if errors.Is(err, service.ErrGitLabUnavailable) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "GitLab 暂不可用或未配置")
		return
	}
	if err != nil {
		response.InternalError(c, "导入 Issue 失败")
		return
	}
	if created {
		response.Created(c, item)
		return
	}
	response.OK(c, item)
}

func (h *APIHandler) ListRepositories(c *gin.Context) {
	items, err := h.app.ListRepositories(c.Request.Context())
	if err != nil {
		response.InternalError(c, "读取仓库列表失败")
		return
	}
	response.OK(c, gin.H{"items": items})
}

type registerRepositoryRequest struct {
	Kind        string   `json:"kind" binding:"required,oneof=issue business"`
	ProjectPath string   `json:"project_path" binding:"required"`
	Description string   `json:"description"`
	TechStack   []string `json:"tech_stack"`
	AgentImage  string   `json:"agent_image"`
}

func (h *APIHandler) RegisterRepository(c *gin.Context) {
	var req registerRepositoryRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "kind 必须为 issue 或 business，且 project_path 必填")
		return
	}
	repo, err := h.app.RegisterRepository(c.Request.Context(), req.Kind, req.ProjectPath, req.Description, req.TechStack, req.AgentImage)
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "仓库登记参数无效")
		return
	}
	if errors.Is(err, service.ErrConflict) {
		response.Error(c, http.StatusConflict, http.StatusConflict, "该 GitLab 项目已登记")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "GitLab 项目不存在")
		return
	}
	if errors.Is(err, service.ErrGitLabUnavailable) {
		response.Error(c, http.StatusBadGateway, http.StatusBadGateway, "GitLab 暂不可用或未配置")
		return
	}
	if err != nil {
		response.InternalError(c, "登记仓库失败")
		return
	}
	response.Created(c, repo)
}

func (h *APIHandler) Runs(c *gin.Context) {
	data, err := h.app.RunsSummary(c.Request.Context())
	if err != nil {
		response.InternalError(c, "读取执行状态失败")
		return
	}
	response.OK(c, data)
}

func (h *APIHandler) Settings(c *gin.Context) { response.OK(c, h.app.Settings()) }

func queryInt(c *gin.Context, key string, fallback int) (int, error) {
	value := c.Query(key)
	if value == "" {
		return fallback, nil
	}
	n, err := strconv.Atoi(value)
	if err != nil {
		return 0, err
	}
	if key == "limit" && (n < 1 || n > 100) {
		return 0, strconv.ErrRange
	}
	if key == "offset" && n < 0 {
		return 0, strconv.ErrRange
	}
	return n, nil
}

var _ = model.IssuePlan{}

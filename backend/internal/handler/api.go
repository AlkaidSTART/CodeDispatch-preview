package handler

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
	"codedispatch-preview/internal/service"
	"codedispatch-preview/pkg/response"
	"github.com/gin-gonic/gin"
)

type APIHandler struct{ app *service.App }

func NewAPIHandler(app *service.App) *APIHandler { return &APIHandler{app: app} }

func legacyOwnershipError(c *gin.Context, err error) bool {
	if !errors.Is(err, repository.ErrLegacyOwnership) {
		return false
	}
	response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "请配置 LEGACY_DATA_OWNER_GITLAB_USER_ID，并先使用对应 GitLab 账号登录以迁移旧数据")
	return true
}

func (h *APIHandler) Inbox(c *gin.Context) {
	data, err := h.app.InboxSummary(c.Request.Context())
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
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
	providerName := strings.TrimSpace(c.Query("provider"))
	var items []model.IssuePlan
	if providerName != "" {
		items, err = h.app.ListIssuePlansByProvider(c.Request.Context(), providerName, strings.TrimSpace(c.Query("status")), limit, offset)
	} else {
		items, err = h.app.ListIssuePlans(c.Request.Context(), strings.TrimSpace(c.Query("status")), limit, offset)
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "筛选状态、limit 或 offset 无效")
		return
	}
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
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
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "读取任务详情失败")
		return
	}
	response.OK(c, item)
}

type saveWorkflowLayoutRequest struct {
	ExpectedRevision *int            `json:"expected_revision" binding:"required,gte=0"`
	Subtasks         *[]workflowTask `json:"subtasks" binding:"required"`
}
type workflowTask struct {
	ID            string `json:"id"`
	Title         string `json:"title" binding:"required"`
	Prompt        string `json:"prompt"`
	RepositoryID  string `json:"repository_id"`
	ExecutionWave int    `json:"execution_wave" binding:"required,min=1,max=100"`
	SortOrder     int    `json:"sort_order" binding:"min=0,max=100"`
}

func (h *APIHandler) SaveWorkflowLayout(c *gin.Context) {
	var req saveWorkflowLayoutRequest
	if err := c.ShouldBindJSON(&req); err != nil {
		response.BadRequest(c, "expected_revision 和有效 subtasks 为必填项")
		return
	}
	tasks := make([]model.Subtask, len(*req.Subtasks))
	for i, task := range *req.Subtasks {
		tasks[i] = model.Subtask{ID: task.ID, Title: task.Title, Prompt: task.Prompt, RepositoryID: task.RepositoryID, ExecutionWave: task.ExecutionWave, SortOrder: task.SortOrder}
	}
	item, err := h.app.SaveWorkflowLayout(c.Request.Context(), c.Param("issueId"), *req.ExpectedRevision, tasks)
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "任务不存在")
		return
	}
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "拆分计划内容无效")
		return
	}
	if errors.Is(err, service.ErrConflict) {
		response.Error(c, http.StatusConflict, http.StatusConflict, "计划已变更或当前状态不可编辑，请刷新后重试")
		return
	}
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "保存拆分计划失败")
		return
	}
	response.OK(c, item)
}

func (h *APIHandler) ListRepositories(c *gin.Context) {
	items, err := h.app.ListRepositories(c.Request.Context())
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "读取仓库列表失败")
		return
	}
	response.OK(c, gin.H{"items": items})
}

func (h *APIHandler) GetRepository(c *gin.Context) {
	item, err := h.app.GetRepository(c.Request.Context(), c.Param("repoId"))
	if errors.Is(err, service.ErrInvalid) {
		response.BadRequest(c, "repoId 无效")
		return
	}
	if errors.Is(err, service.ErrNotFound) {
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "仓库不存在")
		return
	}
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "读取仓库详情失败")
		return
	}
	response.OK(c, item)
}

func (h *APIHandler) Runs(c *gin.Context) {
	data, err := h.app.RunsSummary(c.Request.Context())
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "读取执行状态失败")
		return
	}
	response.OK(c, data)
}
func (h *APIHandler) Settings(c *gin.Context) {
	settings, err := h.app.SettingsForUser(c.Request.Context())
	if err != nil {
		if legacyOwnershipError(c, err) {
			return
		}
		response.InternalError(c, "读取平台设置失败")
		return
	}
	response.OK(c, settings)
}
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

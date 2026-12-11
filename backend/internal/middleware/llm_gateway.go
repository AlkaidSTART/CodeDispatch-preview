package middleware

import (
	"net/http"
	"strings"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/service"

	"github.com/gin-gonic/gin"
)

// LLMGatewayAuth authenticates public OpenAI/Anthropic/Gemini-compatible
// gateway requests with a user-issued client key.
func LLMGatewayAuth(app *service.App) gin.HandlerFunc {
	return func(c *gin.Context) {
		if app == nil {
			writeGatewayAuthError(c, "模型网关服务未配置", http.StatusServiceUnavailable)
			c.Abort()
			return
		}
		key := llmGatewayClientKeyFromRequest(c)
		userID, err := app.AuthenticateLLMGatewayClientKey(c.Request.Context(), key)
		if err != nil {
			writeGatewayAuthError(c, "客户端 API Key 无效或已撤销", http.StatusUnauthorized)
			c.Abort()
			return
		}
		c.Set(UserIDKey, userID)
		c.Request = c.Request.WithContext(auth.WithUserID(c.Request.Context(), userID))
		c.Next()
	}
}

func llmGatewayClientKeyFromRequest(c *gin.Context) string {
	for _, header := range []string{"x-api-key", "x-goog-api-key"} {
		if key := strings.TrimSpace(c.GetHeader(header)); key != "" {
			return key
		}
	}
	authorization := strings.TrimSpace(c.GetHeader("Authorization"))
	if strings.HasPrefix(strings.ToLower(authorization), "bearer ") {
		return strings.TrimSpace(authorization[len("Bearer "):])
	}
	if key := strings.TrimSpace(c.Query("key")); key != "" {
		return key
	}
	return ""
}

func writeGatewayAuthError(c *gin.Context, message string, status int) {
	if strings.HasPrefix(c.Request.URL.Path, "/v1beta/") {
		c.JSON(status, gin.H{"error": gin.H{"code": status, "message": message, "status": "UNAUTHENTICATED"}})
		return
	}
	if strings.HasPrefix(c.Request.URL.Path, "/v1/messages") || c.GetHeader("x-api-key") != "" {
		c.JSON(status, gin.H{"type": "error", "error": gin.H{"type": "authentication_error", "message": message}})
		return
	}
	c.Header("WWW-Authenticate", `Bearer realm="llm-gateway"`)
	c.JSON(status, gin.H{"error": gin.H{"message": message, "type": "authentication_error", "code": "invalid_api_key"}})
}

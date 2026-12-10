package middleware

import (
	"net/http"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/pkg/response"
	"github.com/gin-gonic/gin"
)

const UserIDKey = "authenticated-user-id"

func RequireSession(service *auth.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		if service == nil {
			response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "OAuth 登录未配置")
			c.Abort()
			return
		}
		cookie, err := c.Cookie("codedispatch_session")
		if err != nil {
			response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "请先使用 GitLab 登录")
			c.Abort()
			return
		}
		user, err := service.Authenticate(c.Request.Context(), cookie)
		if err != nil {
			response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "登录状态已失效")
			c.Abort()
			return
		}
		c.Set(UserIDKey, user.ID)
		c.Request = c.Request.WithContext(auth.WithUserID(c.Request.Context(), user.ID))
		c.Next()
	}
}

func OptionalSession(service *auth.Service) gin.HandlerFunc {
	return func(c *gin.Context) {
		if service != nil {
			if cookie, err := c.Cookie("codedispatch_session"); err == nil {
				if user, err := service.Authenticate(c.Request.Context(), cookie); err == nil {
					c.Set(UserIDKey, user.ID)
					c.Request = c.Request.WithContext(auth.WithUserID(c.Request.Context(), user.ID))
				}
			}
		}
		c.Next()
	}
}

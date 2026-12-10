package middleware

import (
	"net/http"
	"net/url"
	"strings"

	"codedispatch-preview/pkg/response"
	"github.com/gin-gonic/gin"
)

func CSRF(frontendURL string) gin.HandlerFunc {
	parsed, _ := url.Parse(frontendURL)
	allowed := ""
	if parsed != nil && parsed.Scheme != "" && parsed.Host != "" {
		allowed = parsed.Scheme + "://" + parsed.Host
	}
	return func(c *gin.Context) {
		if c.Request.Method != http.MethodGet && c.Request.Method != http.MethodHead && c.Request.Method != http.MethodOptions {
			origin := strings.TrimRight(c.GetHeader("Origin"), "/")
			fetchSite := c.GetHeader("Sec-Fetch-Site")
			if origin != "" {
				if origin != allowed {
					response.Error(c, http.StatusForbidden, http.StatusForbidden, "请求来源无效")
					c.Abort()
					return
				}
			} else if fetchSite != "same-origin" {
				response.Error(c, http.StatusForbidden, http.StatusForbidden, "请求来源无效")
				c.Abort()
				return
			}
		}
		c.Next()
	}
}

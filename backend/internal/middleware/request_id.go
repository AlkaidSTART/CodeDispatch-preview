package middleware

import (
	"strings"

	"codedispatch-preview/pkg/response"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

const RequestIDHeader = "X-Request-ID"

// RequestID ensures every request has a unique X-Request-ID in context and response headers.
func RequestID() gin.HandlerFunc {
	return func(c *gin.Context) {
		id := strings.TrimSpace(c.GetHeader(RequestIDHeader))
		if id == "" {
			id = uuid.NewString()
		}
		c.Set(response.RequestIDContextKey, id)
		c.Header(RequestIDHeader, id)
		c.Next()
	}
}

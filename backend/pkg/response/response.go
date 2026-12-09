package response

import (
	"net/http"

	"github.com/gin-gonic/gin"
)

const RequestIDContextKey = "request_id"

// Envelope is the unified JSON response structure for API endpoints.
type Envelope struct {
	Code      int    `json:"code"`
	Message   string `json:"message"`
	Data      any    `json:"data,omitempty"`
	RequestID string `json:"request_id,omitempty"`
}

func requestID(c *gin.Context) string {
	if id, ok := c.Get(RequestIDContextKey); ok {
		if s, ok := id.(string); ok {
			return s
		}
	}
	return ""
}

// OK writes a 200 JSON response with data.
func OK(c *gin.Context, data any) {
	c.JSON(http.StatusOK, Envelope{
		Code:      0,
		Message:   "ok",
		Data:      data,
		RequestID: requestID(c),
	})
}

// Created writes a 201 JSON response with data.
func Created(c *gin.Context, data any) {
	c.JSON(http.StatusCreated, Envelope{
		Code:      0,
		Message:   "created",
		Data:      data,
		RequestID: requestID(c),
	})
}

// Error writes an error JSON response with the given HTTP status and business error code.
func Error(c *gin.Context, httpStatus, code int, message string) {
	c.JSON(httpStatus, Envelope{
		Code:      code,
		Message:   message,
		RequestID: requestID(c),
	})
}

// BadRequest writes a 400 JSON error response.
func BadRequest(c *gin.Context, message string) {
	Error(c, http.StatusBadRequest, http.StatusBadRequest, message)
}

// InternalError writes a 500 JSON error response.
func InternalError(c *gin.Context, message string) {
	Error(c, http.StatusInternalServerError, http.StatusInternalServerError, message)
}

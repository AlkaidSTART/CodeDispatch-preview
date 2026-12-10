package repository

import (
	"context"
	"database/sql"
	"strings"
	"testing"
)

func TestClaimLegacyRowsRequiresExplicitOwner(t *testing.T) {
	store := NewPostgres(&sql.DB{})
	err := store.claimLegacyRows(context.Background(), "user-1")
	if err == nil || !strings.Contains(err.Error(), "LEGACY_DATA_OWNER_GITLAB_USER_ID") {
		t.Fatalf("claimLegacyRows() error=%v, want explicit owner configuration error", err)
	}
}

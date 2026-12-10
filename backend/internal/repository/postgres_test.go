package repository

import "testing"

func TestClaimLegacyRowsRequiresExplicitOwner(t *testing.T) {
	err := legacyOwnershipError("user-1", "", 1)
	if err != ErrLegacyOwnership {
		t.Fatalf("claimLegacyRows() error=%v, want explicit owner configuration error", err)
	}
}

func TestLegacyOwnershipAllowsConfiguredOwnerAndNoLegacyRows(t *testing.T) {
	if err := legacyOwnershipError("user-1", "user-1", 2); err != nil {
		t.Fatalf("configured owner rejected: %v", err)
	}
	if err := legacyOwnershipError("user-2", "user-1", 2); err == nil {
		t.Fatal("non-owner allowed to claim legacy rows")
	}
	if err := legacyOwnershipError("user-2", "", 0); err != nil {
		t.Fatalf("no legacy rows should require no claim: %v", err)
	}
}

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

func TestLegacyOwnerMustExistAndMatchConfiguredGitLabIdentity(t *testing.T) {
	for _, test := range []struct {
		name, requestedUserID, configuredGitLabID, existingConfiguredUserID string
		wantError                                                           bool
	}{
		{name: "configured account exists", requestedUserID: "user-1", configuredGitLabID: "gitlab-42", existingConfiguredUserID: "user-1"},
		{name: "different account requests", requestedUserID: "user-2", configuredGitLabID: "gitlab-42", existingConfiguredUserID: "user-1", wantError: true},
		{name: "configured account has not logged in", requestedUserID: "user-1", configuredGitLabID: "gitlab-42", wantError: true},
		{name: "owner not configured", requestedUserID: "user-1", wantError: true},
	} {
		t.Run(test.name, func(t *testing.T) {
			err := legacyOwnerMayClaim(test.requestedUserID, test.configuredGitLabID, test.existingConfiguredUserID)
			if (err != nil) != test.wantError {
				t.Fatalf("legacyOwnerMayClaim() error=%v, wantError=%v", err, test.wantError)
			}
		})
	}
}

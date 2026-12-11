package repository

import (
	"context"
	"database/sql"
	"errors"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/provider"
)

func (p *Postgres) SaveOAuthState(ctx context.Context, hash, providerName, purpose, userID string, expires time.Time) error {
	var owner any
	if userID != "" {
		owner = userID
	}
	_, err := p.db.ExecContext(ctx, `INSERT INTO oauth_states(state_hash,provider,purpose,user_id,expires_at) VALUES($1,$2,$3,$4,$5)`, hash, providerName, purpose, owner, expires)
	return err
}

func (p *Postgres) ConsumeOAuthState(ctx context.Context, hash, providerName string) (string, string, error) {
	var userID sql.NullString
	var purpose string
	err := p.db.QueryRowContext(ctx, `DELETE FROM oauth_states WHERE state_hash=$1 AND provider=$2 AND expires_at>NOW() RETURNING user_id,purpose`, hash, providerName).Scan(&userID, &purpose)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", auth.ErrInvalidState
	}
	return userID.String, purpose, err
}

func (p *Postgres) CreateUser(ctx context.Context, id, username, passwordHash string) (auth.User, error) {
	var user auth.User
	err := p.db.QueryRowContext(ctx, `INSERT INTO users(id,username,password_hash) VALUES($1,$2,$3) RETURNING id,username`, id, username, passwordHash).Scan(&user.ID, &user.Username)
	if err != nil {
		if isUniqueViolation(err) {
			return auth.User{}, auth.ErrUsernameTaken
		}
		return auth.User{}, err
	}
	return user, nil
}

func (p *Postgres) UserCredentialsByUsername(ctx context.Context, username string) (auth.User, string, error) {
	var user auth.User
	var passwordHash string
	err := p.db.QueryRowContext(ctx, `SELECT id,username,password_hash FROM users WHERE LOWER(username)=LOWER($1)`, username).Scan(&user.ID, &user.Username, &passwordHash)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.User{}, "", auth.ErrInvalidCredentials
	}
	return user, passwordHash, err
}

func (p *Postgres) SaveCredential(ctx context.Context, userID, providerName string, identity provider.Identity, access, refresh []byte, expires *time.Time) error {
	_, err := p.db.ExecContext(ctx, `INSERT INTO provider_credentials(user_id,provider,provider_user_id,account_name,access_token,refresh_token,expires_at) VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(user_id,provider) DO UPDATE SET provider_user_id=EXCLUDED.provider_user_id,account_name=EXCLUDED.account_name,access_token=EXCLUDED.access_token,refresh_token=EXCLUDED.refresh_token,expires_at=EXCLUDED.expires_at,updated_at=NOW()`, userID, providerName, identity.ID, identity.Username, access, nullableBytes(refresh), expires)
	return err
}

func (p *Postgres) CreateSession(ctx context.Context, hash, userID string, expires time.Time) error {
	_, err := p.db.ExecContext(ctx, `INSERT INTO user_sessions(token_hash,user_id,expires_at) VALUES($1,$2,$3)`, hash, userID, expires)
	return err
}

func (p *Postgres) UserBySession(ctx context.Context, hash string) (auth.User, error) {
	var user auth.User
	err := p.db.QueryRowContext(ctx, `SELECT u.id,u.username FROM user_sessions s JOIN users u ON u.id=s.user_id WHERE s.token_hash=$1 AND s.expires_at>NOW()`, hash).Scan(&user.ID, &user.Username)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.User{}, auth.ErrInvalidSession
	}
	return user, err
}

func (p *Postgres) DeleteSession(ctx context.Context, hash string) error {
	_, err := p.db.ExecContext(ctx, `DELETE FROM user_sessions WHERE token_hash=$1`, hash)
	return err
}

func (p *Postgres) ListCredentials(ctx context.Context, userID string) ([]auth.Credential, error) {
	rows, err := p.db.QueryContext(ctx, `SELECT provider,provider_user_id,account_name FROM provider_credentials WHERE user_id=$1 ORDER BY provider`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	items := make([]auth.Credential, 0, 3)
	for rows.Next() {
		var item auth.Credential
		if err := rows.Scan(&item.Provider, &item.ProviderUserID, &item.Account); err != nil {
			return nil, err
		}
		items = append(items, item)
	}
	return items, rows.Err()
}

func (p *Postgres) GetCredential(ctx context.Context, userID, providerName string) (auth.StoredCredential, error) {
	var credential auth.StoredCredential
	var expires sql.NullTime
	err := p.db.QueryRowContext(ctx, `SELECT provider_user_id,account_name,access_token,refresh_token,expires_at FROM provider_credentials WHERE user_id=$1 AND provider=$2`, userID, providerName).Scan(&credential.ProviderUserID, &credential.Account, &credential.AccessToken, &credential.RefreshToken, &expires)
	if errors.Is(err, sql.ErrNoRows) {
		return auth.StoredCredential{}, auth.ErrNotConfigured
	}
	if err != nil {
		return auth.StoredCredential{}, err
	}
	if expires.Valid {
		value := expires.Time
		credential.ExpiresAt = &value
	}
	return credential, nil
}

func (p *Postgres) DisconnectProvider(ctx context.Context, userID, providerName string) error {
	_, err := p.db.ExecContext(ctx, `DELETE FROM provider_credentials WHERE user_id=$1 AND provider=$2`, userID, providerName)
	return err
}

func (p *Postgres) DeleteRepository(ctx context.Context, userID, repoID string) error {
	if err := p.claimLegacyRows(ctx, userID); err != nil {
		return err
	}
	result, err := p.db.ExecContext(ctx, `DELETE FROM repositories WHERE id=$1 AND owner_id=$2`, repoID, userID)
	if err != nil {
		return err
	}
	count, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if count == 0 {
		return ErrNotFound
	}
	return nil
}

func nullableBytes(value []byte) any {
	if len(value) == 0 {
		return nil
	}
	return value
}

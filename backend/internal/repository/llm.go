package repository

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"

	"codedispatch-preview/internal/model"
)

func (p *Postgres) GetLLMGatewayConfig(ctx context.Context, userID string) (model.StoredLLMGatewayConfig, error) {
	var cfg model.StoredLLMGatewayConfig
	var modelsRaw []byte
	err := p.db.QueryRowContext(
		ctx,
		`SELECT user_id, base_url, api_key_encrypted, api_key_hint, available_models, default_model, split_model, coding_model, review_model, updated_at
		 FROM llm_gateway_configs
		 WHERE user_id = $1`,
		userID,
	).Scan(
		&cfg.UserID,
		&cfg.BaseURL,
		&cfg.APIKeyEncrypted,
		&cfg.APIKeyHint,
		&modelsRaw,
		&cfg.DefaultModel,
		&cfg.SplitModel,
		&cfg.CodingModel,
		&cfg.ReviewModel,
		&cfg.UpdatedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return model.StoredLLMGatewayConfig{}, ErrNotFound
	}
	if err != nil {
		return model.StoredLLMGatewayConfig{}, err
	}
	if err := json.Unmarshal(modelsRaw, &cfg.AvailableModels); err != nil {
		cfg.AvailableModels = []string{}
	}
	if cfg.AvailableModels == nil {
		cfg.AvailableModels = []string{}
	}
	return cfg, nil
}

func (p *Postgres) UpsertLLMGatewayConfig(ctx context.Context, userID string, cfg model.StoredLLMGatewayConfig) (model.StoredLLMGatewayConfig, error) {
	models := cfg.AvailableModels
	if models == nil {
		models = []string{}
	}
	modelsJSON, err := json.Marshal(models)
	if err != nil {
		return model.StoredLLMGatewayConfig{}, err
	}
	var saved model.StoredLLMGatewayConfig
	var modelsRaw []byte
	err = p.db.QueryRowContext(
		ctx,
		`INSERT INTO llm_gateway_configs (
			user_id, base_url, api_key_encrypted, api_key_hint, available_models,
			default_model, split_model, coding_model, review_model, updated_at
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
		ON CONFLICT (user_id) DO UPDATE SET
			base_url = EXCLUDED.base_url,
			api_key_encrypted = EXCLUDED.api_key_encrypted,
			api_key_hint = EXCLUDED.api_key_hint,
			available_models = EXCLUDED.available_models,
			default_model = EXCLUDED.default_model,
			split_model = EXCLUDED.split_model,
			coding_model = EXCLUDED.coding_model,
			review_model = EXCLUDED.review_model,
			updated_at = NOW()
		RETURNING user_id, base_url, api_key_encrypted, api_key_hint, available_models, default_model, split_model, coding_model, review_model, updated_at`,
		userID,
		cfg.BaseURL,
		nullableBytes(cfg.APIKeyEncrypted),
		cfg.APIKeyHint,
		modelsJSON,
		cfg.DefaultModel,
		cfg.SplitModel,
		cfg.CodingModel,
		cfg.ReviewModel,
	).Scan(
		&saved.UserID,
		&saved.BaseURL,
		&saved.APIKeyEncrypted,
		&saved.APIKeyHint,
		&modelsRaw,
		&saved.DefaultModel,
		&saved.SplitModel,
		&saved.CodingModel,
		&saved.ReviewModel,
		&saved.UpdatedAt,
	)
	if err != nil {
		return model.StoredLLMGatewayConfig{}, err
	}
	if err := json.Unmarshal(modelsRaw, &saved.AvailableModels); err != nil {
		saved.AvailableModels = []string{}
	}
	if saved.AvailableModels == nil {
		saved.AvailableModels = []string{}
	}
	return saved, nil
}

func scanLLMGatewayConnection(scanner interface{ Scan(...any) error }) (model.StoredLLMGatewayConnection, error) {
	var cfg model.StoredLLMGatewayConnection
	var modelsRaw []byte
	err := scanner.Scan(
		&cfg.ID,
		&cfg.UserID,
		&cfg.Name,
		&cfg.Protocol,
		&cfg.BaseURL,
		&cfg.APIKeyEncrypted,
		&cfg.APIKeyHint,
		&modelsRaw,
		&cfg.CreatedAt,
		&cfg.UpdatedAt,
	)
	if err != nil {
		return model.StoredLLMGatewayConnection{}, err
	}
	cfg.AvailableModels = decodeModelNames(modelsRaw)
	return cfg, nil
}

func decodeModelNames(raw []byte) []string {
	models := []string{}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &models)
	}
	if models == nil {
		models = []string{}
	}
	return models
}

func (p *Postgres) ListLLMGatewayConnections(ctx context.Context, userID string) ([]model.StoredLLMGatewayConnection, error) {
	rows, err := p.db.QueryContext(
		ctx,
		`SELECT id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models, created_at, updated_at
		 FROM llm_gateway_connections
		 WHERE user_id = $1
		 ORDER BY created_at, id`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.StoredLLMGatewayConnection, 0)
	for rows.Next() {
		cfg, scanErr := scanLLMGatewayConnection(rows)
		if scanErr != nil {
			return nil, scanErr
		}
		result = append(result, cfg)
	}
	return result, rows.Err()
}

func (p *Postgres) GetLLMGatewayConnection(ctx context.Context, userID, connectionID string) (model.StoredLLMGatewayConnection, error) {
	cfg, err := scanLLMGatewayConnection(p.db.QueryRowContext(
		ctx,
		`SELECT id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models, created_at, updated_at
		 FROM llm_gateway_connections
		 WHERE user_id = $1 AND id = $2`,
		userID,
		connectionID,
	))
	if errors.Is(err, sql.ErrNoRows) {
		return model.StoredLLMGatewayConnection{}, ErrNotFound
	}
	return cfg, err
}

func (p *Postgres) CreateLLMGatewayConnection(ctx context.Context, cfg model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	modelsJSON, err := json.Marshal(cfg.AvailableModels)
	if err != nil {
		return model.StoredLLMGatewayConnection{}, err
	}
	saved, err := scanLLMGatewayConnection(p.db.QueryRowContext(
		ctx,
		`INSERT INTO llm_gateway_connections (
			id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models
		) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		RETURNING id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models, created_at, updated_at`,
		cfg.ID,
		cfg.UserID,
		cfg.Name,
		cfg.Protocol,
		cfg.BaseURL,
		nullableBytes(cfg.APIKeyEncrypted),
		cfg.APIKeyHint,
		modelsJSON,
	))
	if isUniqueViolation(err) {
		return model.StoredLLMGatewayConnection{}, ErrConflict
	}
	return saved, err
}

func (p *Postgres) UpdateLLMGatewayConnection(ctx context.Context, cfg model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	modelsJSON, err := json.Marshal(cfg.AvailableModels)
	if err != nil {
		return model.StoredLLMGatewayConnection{}, err
	}
	saved, err := scanLLMGatewayConnection(p.db.QueryRowContext(
		ctx,
		`UPDATE llm_gateway_connections
		 SET name = $3, protocol = $4, base_url = $5, api_key_encrypted = $6, api_key_hint = $7,
		     available_models = $8, updated_at = NOW()
		 WHERE user_id = $1 AND id = $2
		 RETURNING id, user_id, name, protocol, base_url, api_key_encrypted, api_key_hint, available_models, created_at, updated_at`,
		cfg.UserID,
		cfg.ID,
		cfg.Name,
		cfg.Protocol,
		cfg.BaseURL,
		nullableBytes(cfg.APIKeyEncrypted),
		cfg.APIKeyHint,
		modelsJSON,
	))
	if errors.Is(err, sql.ErrNoRows) {
		return model.StoredLLMGatewayConnection{}, ErrNotFound
	}
	return saved, err
}

func (p *Postgres) DeleteLLMGatewayConnection(ctx context.Context, userID, connectionID string) error {
	result, err := p.db.ExecContext(
		ctx,
		`DELETE FROM llm_gateway_connections WHERE user_id = $1 AND id = $2`,
		userID,
		connectionID,
	)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (p *Postgres) CreateLLMGatewayClientKey(ctx context.Context, key model.StoredLLMGatewayClientKey) (model.StoredLLMGatewayClientKey, error) {
	var saved model.StoredLLMGatewayClientKey
	err := p.db.QueryRowContext(
		ctx,
		`INSERT INTO llm_gateway_client_keys (id, user_id, name, key_hash, key_prefix)
		 VALUES ($1, $2, $3, $4, $5)
		 RETURNING id, user_id, name, key_hash, key_prefix, created_at, revoked_at, last_used_at`,
		key.ID,
		key.UserID,
		key.Name,
		key.KeyHash,
		key.KeyPrefix,
	).Scan(
		&saved.ID,
		&saved.UserID,
		&saved.Name,
		&saved.KeyHash,
		&saved.KeyPrefix,
		&saved.CreatedAt,
		&saved.RevokedAt,
		&saved.LastUsedAt,
	)
	if isUniqueViolation(err) {
		return model.StoredLLMGatewayClientKey{}, ErrConflict
	}
	return saved, err
}

func (p *Postgres) ListLLMGatewayClientKeys(ctx context.Context, userID string) ([]model.StoredLLMGatewayClientKey, error) {
	rows, err := p.db.QueryContext(
		ctx,
		`SELECT id, user_id, name, key_hash, key_prefix, created_at, revoked_at, last_used_at
		 FROM llm_gateway_client_keys
		 WHERE user_id = $1
		 ORDER BY created_at DESC, id`,
		userID,
	)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := make([]model.StoredLLMGatewayClientKey, 0)
	for rows.Next() {
		var key model.StoredLLMGatewayClientKey
		if err := rows.Scan(
			&key.ID,
			&key.UserID,
			&key.Name,
			&key.KeyHash,
			&key.KeyPrefix,
			&key.CreatedAt,
			&key.RevokedAt,
			&key.LastUsedAt,
		); err != nil {
			return nil, err
		}
		result = append(result, key)
	}
	return result, rows.Err()
}

func (p *Postgres) GetActiveLLMGatewayClientKeyByHash(ctx context.Context, keyHash string) (model.StoredLLMGatewayClientKey, error) {
	var key model.StoredLLMGatewayClientKey
	err := p.db.QueryRowContext(
		ctx,
		`SELECT id, user_id, name, key_hash, key_prefix, created_at, revoked_at, last_used_at
		 FROM llm_gateway_client_keys
		 WHERE key_hash = $1 AND revoked_at IS NULL`,
		keyHash,
	).Scan(
		&key.ID,
		&key.UserID,
		&key.Name,
		&key.KeyHash,
		&key.KeyPrefix,
		&key.CreatedAt,
		&key.RevokedAt,
		&key.LastUsedAt,
	)
	if errors.Is(err, sql.ErrNoRows) {
		return model.StoredLLMGatewayClientKey{}, ErrNotFound
	}
	return key, err
}

func (p *Postgres) RevokeLLMGatewayClientKey(ctx context.Context, userID, keyID string) error {
	result, err := p.db.ExecContext(
		ctx,
		`UPDATE llm_gateway_client_keys
		 SET revoked_at = COALESCE(revoked_at, NOW())
		 WHERE user_id = $1 AND id = $2`,
		userID,
		keyID,
	)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return ErrNotFound
	}
	return nil
}

func (p *Postgres) TouchLLMGatewayClientKey(ctx context.Context, keyID string) error {
	_, err := p.db.ExecContext(
		ctx,
		`UPDATE llm_gateway_client_keys SET last_used_at = NOW() WHERE id = $1`,
		keyID,
	)
	return err
}

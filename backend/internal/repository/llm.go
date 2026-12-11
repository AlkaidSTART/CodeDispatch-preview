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

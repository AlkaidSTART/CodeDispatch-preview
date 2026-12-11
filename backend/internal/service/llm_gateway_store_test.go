package service

import (
	"context"
	"errors"
	"strings"
	"time"

	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
)

func (m *memoryLLMStore) ensureProtocolMaps() {
	if m.connections == nil {
		m.connections = map[string]model.StoredLLMGatewayConnection{}
	}
	if m.clientKeys == nil {
		m.clientKeys = map[string]model.StoredLLMGatewayClientKey{}
	}
}

func (m *memoryLLMStore) ListLLMGatewayConnections(_ context.Context, userID string) ([]model.StoredLLMGatewayConnection, error) {
	m.ensureProtocolMaps()
	result := []model.StoredLLMGatewayConnection{}
	for _, connection := range m.connections {
		if connection.UserID == userID {
			result = append(result, connection)
		}
	}
	return result, nil
}

func (m *memoryLLMStore) GetLLMGatewayConnection(_ context.Context, userID, connectionID string) (model.StoredLLMGatewayConnection, error) {
	m.ensureProtocolMaps()
	connection, ok := m.connections[connectionID]
	if !ok || connection.UserID != userID {
		return model.StoredLLMGatewayConnection{}, repository.ErrNotFound
	}
	return connection, nil
}

func (m *memoryLLMStore) CreateLLMGatewayConnection(_ context.Context, connection model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	m.ensureProtocolMaps()
	now := time.Now().UTC()
	connection.CreatedAt = now
	connection.UpdatedAt = now
	m.connections[connection.ID] = connection
	return connection, nil
}

func (m *memoryLLMStore) UpdateLLMGatewayConnection(_ context.Context, connection model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	m.ensureProtocolMaps()
	existing, ok := m.connections[connection.ID]
	if !ok || existing.UserID != connection.UserID {
		return model.StoredLLMGatewayConnection{}, repository.ErrNotFound
	}
	connection.CreatedAt = existing.CreatedAt
	connection.UpdatedAt = time.Now().UTC()
	m.connections[connection.ID] = connection
	return connection, nil
}

func (m *memoryLLMStore) DeleteLLMGatewayConnection(_ context.Context, userID, connectionID string) error {
	m.ensureProtocolMaps()
	connection, ok := m.connections[connectionID]
	if !ok || connection.UserID != userID {
		return repository.ErrNotFound
	}
	delete(m.connections, connectionID)
	return nil
}

func (m *memoryLLMStore) CreateLLMGatewayClientKey(_ context.Context, key model.StoredLLMGatewayClientKey) (model.StoredLLMGatewayClientKey, error) {
	m.ensureProtocolMaps()
	key.CreatedAt = time.Now().UTC()
	m.clientKeys[key.ID] = key
	return key, nil
}

func (m *memoryLLMStore) ListLLMGatewayClientKeys(_ context.Context, userID string) ([]model.StoredLLMGatewayClientKey, error) {
	m.ensureProtocolMaps()
	result := []model.StoredLLMGatewayClientKey{}
	for _, key := range m.clientKeys {
		if key.UserID == userID {
			result = append(result, key)
		}
	}
	return result, nil
}

func (m *memoryLLMStore) GetActiveLLMGatewayClientKeyByHash(_ context.Context, keyHash string) (model.StoredLLMGatewayClientKey, error) {
	m.ensureProtocolMaps()
	for _, key := range m.clientKeys {
		if key.KeyHash == keyHash && key.RevokedAt == nil {
			return key, nil
		}
	}
	return model.StoredLLMGatewayClientKey{}, repository.ErrNotFound
}

func (m *memoryLLMStore) RevokeLLMGatewayClientKey(_ context.Context, userID, keyID string) error {
	m.ensureProtocolMaps()
	key, ok := m.clientKeys[keyID]
	if !ok || key.UserID != userID {
		return repository.ErrNotFound
	}
	now := time.Now().UTC()
	key.RevokedAt = &now
	m.clientKeys[keyID] = key
	return nil
}

func (m *memoryLLMStore) TouchLLMGatewayClientKey(_ context.Context, keyID string) error {
	m.ensureProtocolMaps()
	key, ok := m.clientKeys[keyID]
	if !ok {
		return errors.New("key not found")
	}
	now := time.Now().UTC()
	key.LastUsedAt = &now
	m.clientKeys[keyID] = key
	return nil
}

var _ LLMGatewayConnectionStore = (*memoryLLMStore)(nil)
var _ LLMGatewayClientKeyStore = (*memoryLLMStore)(nil)

func keyContainsPlaintext(raw []byte, plaintext string) bool {
	return strings.Contains(string(raw), plaintext)
}

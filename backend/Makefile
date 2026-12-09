APP_NAME := server
CMD_DIR  := ./cmd/server
BIN_DIR  := ./bin
AIR      := $(shell command -v air 2>/dev/null || echo "$$(go env GOPATH)/bin/air")

.PHONY: dev run build test tidy clean

dev:
	$(AIR) -c .air.toml

run:
	go run $(CMD_DIR)

build:
	@mkdir -p $(BIN_DIR)
	go build -o $(BIN_DIR)/$(APP_NAME) $(CMD_DIR)

test:
	go test -v ./...

tidy:
	go mod tidy

clean:
	rm -rf $(BIN_DIR)

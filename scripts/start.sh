#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"
COMPOSE_FILE="${ROOT_DIR}/docker-compose.yml"

FRONTEND_PORT="${FRONTEND_PORT:-5173}"
BACKEND_PORT="${BACKEND_PORT:-8080}"

usage() {
  cat <<EOF
Usage: $(basename "$0") [options]

Docker 一键拉起前后端服务 (CodeDispatch)

Options:
  --no-build    直接启动，不重新构建镜像
  -f, --logs    启动后持续查看前后端日志
  --down, stop  停止并清理前后端容器
  -h, --help    显示帮助信息

Environment variables:
  FRONTEND_PORT 前端对外端口 (默认: 5173)
  BACKEND_PORT  后端对外端口 (默认: 8080)
EOF
}

check_docker() {
  if ! command -v docker >/dev/null 2>&1; then
    echo "[ERROR] 未检测到 docker，请先安装 Docker Desktop 或 Docker Engine。" >&2
    exit 1
  fi

  if ! docker info >/dev/null 2>&1; then
    echo "[ERROR] Docker 守护进程未运行，请先启动 Docker。" >&2
    exit 1
  fi

  if docker compose version >/dev/null 2>&1; then
    COMPOSE_CMD=(docker compose)
  elif command -v docker-compose >/dev/null 2>&1; then
    COMPOSE_CMD=(docker-compose)
  else
    echo "[ERROR] 未检测到 docker compose，请安装 Docker Compose。" >&2
    exit 1
  fi
}

ensure_env() {
  local env_file="${ROOT_DIR}/backend/.env"
  local env_example="${ROOT_DIR}/backend/.env.example"
  if [[ ! -f "${env_file}" && -f "${env_example}" ]]; then
    echo "[INFO] 未找到 backend/.env，已从 backend/.env.example 自动复制默认配置。"
    cp "${env_example}" "${env_file}"
  fi

  if [[ -f "${env_file}" ]] && ! grep -Eq '^TOKEN_ENCRYPTION_KEY=.{1,}$' "${env_file}"; then
    echo "[ERROR] 请先在 backend/.env 设置 TOKEN_ENCRYPTION_KEY。" >&2
    echo "       macOS/Linux: openssl rand -base64 32" >&2
    exit 1
  fi
}

main() {
  local do_build=true
  local follow_logs=false
  local do_down=false

  while [[ $# -gt 0 ]]; do
    case "$1" in
      --no-build)
        do_build=false
        shift
        ;;
      -f|--logs)
        follow_logs=true
        shift
        ;;
      --down|stop)
        do_down=true
        shift
        ;;
      -h|--help)
        usage
        exit 0
        ;;
      *)
        echo "[ERROR] 未知参数: $1" >&2
        usage
        exit 1
        ;;
    esac
  done

  check_docker

  if [[ ! -f "${COMPOSE_FILE}" ]]; then
    echo "[ERROR] 未找到 ${COMPOSE_FILE}" >&2
    exit 1
  fi

  if [[ "${do_down}" == true ]]; then
    echo "[INFO] 正在停止并移除前后端容器..."
    "${COMPOSE_CMD[@]}" -f "${COMPOSE_FILE}" down
    echo "[INFO] 服务已停止。"
    exit 0
  fi

  ensure_env

  local up_args=(-f "${COMPOSE_FILE}" up -d)
  if [[ "${do_build}" == true ]]; then
    up_args+=(--build)
  fi

  echo "[INFO] 正在通过 Docker Compose 启动前后端服务..."
  FRONTEND_PORT="${FRONTEND_PORT}" BACKEND_PORT="${BACKEND_PORT}" \
    "${COMPOSE_CMD[@]}" "${up_args[@]}"

  echo ""
  echo "========================================"
  echo "  CodeDispatch 前后端服务已启动"
  echo "  Frontend: http://localhost:${FRONTEND_PORT}"
  echo "  Backend:  http://localhost:${BACKEND_PORT}"
  echo "  Healthz:  http://localhost:${BACKEND_PORT}/healthz"
  echo "========================================"
  echo "查看日志: ${COMPOSE_CMD[*]} -f ${COMPOSE_FILE} logs -f"
  echo "停止服务: ${SCRIPT_DIR}/start.sh --down"

  if [[ "${follow_logs}" == true ]]; then
    echo ""
    "${COMPOSE_CMD[@]}" -f "${COMPOSE_FILE}" logs -f
  fi
}

main "$@"

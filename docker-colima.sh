#!/bin/bash
# Script para ejecutar chatbot con Colima en Mac

echo "=== Script de Docker con Colima para Mac ==="

# Verificar si Colima está corriendo
if ! colima status 2>/dev/null | grep -q "Running"; then
    echo "🚀 Iniciando Colima..."
    colima start --cpu 4 --memory 8
else
    echo "✅ Colima ya está corriendo"
fi

# Configurar Docker para usar Colima
export DOCKER_HOST=unix://${HOME}/.colima/default/docker.sock

echo ""
echo "=== Deteniendo procesos locales ==="
ps aux | grep -v grep | grep "node src/index" | awk '{print $2}' | xargs kill -9 2>/dev/null || true
sleep 2

echo ""
echo "=== Construyendo imagen Docker ==="
docker build -t chatbot-image .

echo ""
echo "=== Eliminando contenedor anterior si existe ==="
docker rm -f chatbotP 2>/dev/null || echo "No hay contenedor anterior"

echo ""
echo "=== Iniciando contenedor chatbotP ==="
docker run -d \
  --name chatbotP \
  -p 3000:3000 \
  -v $(pwd)/.wwebjs_auth:/app/.wwebjs_auth \
  -v $(pwd)/citas.json:/app/citas.json \
  -v $(pwd)/.env:/app/.env \
  -e NODE_ENV=production \
  -e PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true \
  -e PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium \
  --restart unless-stopped \
  chatbot-image

echo ""
echo "=== Verificando contenedor ==="
sleep 5
docker ps | grep chatbotP

echo ""
echo "=== Logs del contenedor ==="
docker logs chatbotP --tail 20

echo ""
echo "==================================="
echo "✅ Contenedor chatbotP iniciado"
echo "📱 Panel disponible en: http://localhost:3000"
echo ""
echo "📋 Comandos útiles:"
echo "  Ver logs:     docker logs chatbotP -f"
echo "  Detener:      docker stop chatbotP"
echo "  Iniciar:      docker start chatbotP"
echo "  Reiniciar:    docker restart chatbotP"
echo "  Eliminar:     docker rm -f chatbotP"
echo "==================================="

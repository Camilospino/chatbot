# WhatsApp Chatbot

Asistente virtual de WhatsApp construido con Node.js, `whatsapp-web.js` y Docker.

## Configuración

Copia el archivo de variables de entorno:

```bash
cp .env.example .env
```

Edita `.env` con los datos de tu negocio:

- `NOMBRE_EMPRESA`
- `SERVICIOS`
- `PRECIOS`
- `CIUDAD_O_ZONA`
- `HORARIO`
- `URL`
- `NUMERO_DIRECTO`
- `LINK_CALENDARIO`

## Uso con Docker

```bash
docker-compose up --build
```

La primera vez deberás escanear el QR que aparece en la consola con WhatsApp Web.

La sesión se guarda en el volumen `./.wwebjs_auth`, así que no tendrás que escanear el QR en cada reinicio.

## Healthcheck

```
http://localhost:3000/health
```

## Sin Docker

```bash
npm install
npm start
```

> Requiere Chrome/Chromium instalado localmente.

## Personalidad del bot

- Responde corto y claro (máximo 3 oraciones).
- Usa formato compatible con WhatsApp: negrita, cursiva, listas, tachado.
- Tono amigable, cercano y natural.
- No inventa información.
- Deriva a agente humano con la palabra *AGENTE*.

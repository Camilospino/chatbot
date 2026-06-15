const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcodeTerminal = require('qrcode-terminal');
const QRCode = require('qrcode');
const express = require('express');
const { createServer } = require('http');
const { Server } = require('socket.io');
const config = require('./config');
const { handleMessage } = require('./bot');

// Manejo de errores global para evitar que el bot se detenga
process.on('uncaughtException', (err) => {
  console.error('Error no capturado:', err.message);
  console.error(err.stack);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Promesa rechazada no manejada:', reason);
});

let restartAttempts = 0;
const MAX_RESTART_ATTEMPTS = 5;

// Estado del bot
let botState = {
  connected: false,
  qr: null,
  ready: false,
  disconnected: false
};

// Historial de conversaciones (persistente en memoria durante ejecución)
const conversations = {};

const client = new Client({
  authStrategy: new LocalAuth({ dataPath: './.wwebjs_auth' }),
  puppeteer: {
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || undefined,
  },
});

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer);

app.use(express.json());
app.use(express.static('public'));
app.get('/health', (req, res) => res.json({ status: 'ok' }));

// Modo de cada conversación: 'ia' o 'humano' (default: 'ia')
const chatModes = {};

client.on('qr', async (qr) => {
  console.log('Escanea este QR con WhatsApp:');
  botState = { connected: false, qr: qr, ready: false, disconnected: false };
  qrcodeTerminal.generate(qr, { small: true });
  await QRCode.toFile('/Users/camilorodriguez/Desktop/chatbot/public/qr.png', qr, { width: 400 });
  const qrBase64 = await QRCode.toDataURL(qr, { width: 400 });
  io.emit('qr', qrBase64);
});

client.on('ready', () => {
  console.log('Bot conectado y listo.');
  botState = { connected: true, qr: null, ready: true, disconnected: false };
  io.emit('bot-ready');
});

client.on('authenticated', () => {
  console.log('Bot autenticado.');
  botState.authenticated = true;
});

client.on('auth_failure', (msg) => {
  console.error('Error de autenticación:', msg);
  botState = { connected: false, qr: null, ready: false, disconnected: true };
});

client.on('disconnected', (reason) => {
  console.log('Bot desconectado:', reason);
  botState = { connected: false, qr: null, ready: false, disconnected: true };
  io.emit('bot-disconnected');
});

client.on('error', (error) => {
  console.error('Error del cliente:', error.message);
});

// Función para reiniciar el cliente de forma segura
function restartClient() {
  if (restartAttempts >= MAX_RESTART_ATTEMPTS) {
    console.error('Máximo de intentos de reinicio alcanzado. Reiniciando en 60 segundos...');
    setTimeout(() => {
      restartAttempts = 0;
      restartClient();
    }, 60000);
    return;
  }

  restartAttempts++;
  console.log(`Reiniciando cliente (intento ${restartAttempts}/${MAX_RESTART_ATTEMPTS})...`);

  try {
    // Limpiar sesión si hay problemas
    const fs = require('fs');
    const path = require('path');
    const authPath = path.join(__dirname, '..', '.wwebjs_auth');
    
    if (fs.existsSync(authPath)) {
      fs.rmSync(authPath, { recursive: true, force: true });
      console.log('Sesión limpiada para reinicio fresco');
    }
  } catch (e) {
    console.error('Error limpiando sesión:', e.message);
  }

  setTimeout(() => {
    try {
      client.initialize();
      console.log('Cliente reiniciado');
    } catch (e) {
      console.error('Error reiniciando cliente:', e.message);
      restartClient();
    }
  }, 5000);
}

app.get('/status', (req, res) => res.json({ status: 'ok' }));

// Endpoint para obtener estado actual del bot y conversaciones
app.get('/bot-state', (req, res) => {
  res.json({
    state: botState,
    conversations: Object.keys(conversations).reduce((acc, phone) => {
      acc[phone] = {
        phone: conversations[phone].phone,
        messages: conversations[phone].messages,
        unread: conversations[phone].unread,
        mode: chatModes[phone] || 'ia'
      };
      return acc;
    }, {})
  });
});

// Endpoint para cambiar modo de una conversación (ia/humano)
app.post('/chat-mode', (req, res) => {
  const { phone, mode } = req.body;
  
  if (!phone || !mode || !['ia', 'humano'].includes(mode)) {
    return res.status(400).json({ error: 'Parámetros inválidos. Se requiere phone y mode (ia/humano)' });
  }
  
  chatModes[phone] = mode;
  console.log(`[${phone}] Modo cambiado a: ${mode}`);
  
  // Notificar a todos los clientes del cambio
  io.emit('chat-mode-changed', { phone, mode });
  
  res.json({ phone, mode, message: `Modo cambiado a ${mode}` });
});

// Endpoint para enviar mensaje manual (modo humano)
app.post('/send-message', async (req, res) => {
  const { phone, message } = req.body;
  
  if (!phone || !message) {
    return res.status(400).json({ error: 'Se requiere phone y message' });
  }
  
  if (!botState.ready) {
    return res.status(503).json({ error: 'Bot no está conectado a WhatsApp' });
  }
  
  try {
    // Verificar que el cliente esté listo
    if (!client || !client.info) {
      return res.status(503).json({ error: 'Cliente de WhatsApp no inicializado' });
    }
    
    // Verificar que el número tenga el formato correcto
    const chatId = phone.includes('@c.us') ? phone : `${phone}@c.us`;
    
    // Enviar mensaje
    const sent = await client.sendMessage(chatId, message);
    
    if (!sent) {
      throw new Error('No se pudo enviar el mensaje');
    }
    
    // Guardar en conversación
    if (!conversations[chatId]) {
      conversations[chatId] = { phone: chatId, messages: [], unread: 0 };
    }
    conversations[chatId].messages.push({ 
      text: message, 
      type: 'outgoing', 
      time: Date.now(),
      manual: true 
    });
    
    // Emitir evento a todos los clientes conectados
    io.emit('message', { 
      from: chatId, 
      text: message, 
      type: 'outgoing', 
      time: Date.now(),
      manual: true 
    });
    
    console.log(`[${chatId}] Mensaje manual enviado: ${message}`);
    res.json({ success: true, phone: chatId, message });
  } catch (error) {
    console.error('Error enviando mensaje manual:', error.message);
    res.status(500).json({ error: error.message || 'Error desconocido al enviar mensaje' });
  }
});

client.on('message', async (msg) => {
  if (msg.fromMe || !msg.body) return;

  const from = msg.from;
  const text = msg.body;
  
  // Inicializar modo si no existe (default: ia)
  if (!chatModes[from]) {
    chatModes[from] = 'ia';
  }

  // Guardar conversación
  if (!conversations[from]) {
    conversations[from] = { phone: from, messages: [], unread: 0, mode: 'ia' };
  }
  conversations[from].messages.push({ text, type: 'incoming', time: Date.now() });
  conversations[from].mode = chatModes[from];

  console.log(`[${from}] ${text} (modo: ${chatModes[from]})`);
  io.emit('message', { from, text, type: 'incoming', time: Date.now(), mode: chatModes[from] });

  // Solo responder con IA si el modo es 'ia'
  if (chatModes[from] === 'ia') {
    const replies = handleMessage(from, text);
    for (const reply of replies) {
      if (!reply) continue;
      await client.sendMessage(from, reply);
      conversations[from].messages.push({ text: reply, type: 'outgoing', time: Date.now() });
      io.emit('message', { from, text: reply, type: 'outgoing', time: Date.now() });
    }
  } else {
    console.log(`[${from}] Mensaje recibido en modo humano - IA no responde`);
    // Notificar al panel que hay mensaje pendiente de respuesta humana
    io.emit('pending-human-response', { from, text, time: Date.now() });
  }
});

client.initialize();

httpServer.listen(config.port, () => {
  console.log(`Panel y healthcheck en puerto ${config.port}`);
  console.log(`URL del panel: http://localhost:${config.port}`);
});

// Mantener el proceso vivo
setInterval(() => {
  // Health check interno cada 30 segundos
  if (!botState.ready && !botState.qr && restartAttempts < MAX_RESTART_ATTEMPTS) {
    console.log('Verificando estado del bot...');
  }
}, 30000);

console.log('Bot iniciado. Esperando conexión de WhatsApp...');

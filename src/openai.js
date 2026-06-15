const OpenAI = require('openai');

// Configuración de OpenAI
const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

// Sistema de memoria de conversaciones
const conversationMemory = new Map();

// Detectar emociones en el texto
function detectEmotion(text) {
  const lower = text.toLowerCase();
  
  // Palabras de enojo/frustración
  const angerWords = ['maldito', 'estupido', 'imbecil', 'idiota', 'odio', 'rabia', 'furioso', 'mierda', 'carajo', 'puta', 'mierda', 'asco', 'estafa', 'timaron', 'robado'];
  
  // Palabras de urgencia
  const urgencyWords = ['urgente', 'ya', 'ahora', 'inmediato', 'rapido', 'pronto', 'emergencia', 'critical', 'asap'];
  
  // Palabras de frustración
  const frustrationWords = ['no sirve', 'no funciona', 'malo', 'pesimo', 'terrible', 'horrible', 'peor', 'problema', 'error', 'falla', 'defecto'];
  
  // Insultos
  const insultWords = ['marica', 'maricon', 'gay', 'perra', 'zorra', 'hijueputa', 'gonorrea', 'malparido', 'bastardo'];
  
  let emotion = 'neutral';
  let score = 0;
  
  for (const word of angerWords) {
    if (lower.includes(word)) { emotion = 'enojo'; score += 2; }
  }
  
  for (const word of urgencyWords) {
    if (lower.includes(word)) { emotion = 'urgencia'; score += 1; }
  }
  
  for (const word of frustrationWords) {
    if (lower.includes(word)) { emotion = 'frustracion'; score += 1; }
  }
  
  for (const word of insultWords) {
    if (lower.includes(word)) { emotion = 'insulto'; score += 3; }
  }
  
  return { emotion, score };
}

// Obtener o crear memoria de conversación
function getConversationMemory(userId) {
  if (!conversationMemory.has(userId)) {
    conversationMemory.set(userId, {
      messages: [],
      lastIntent: null,
      context: {},
      emotionHistory: []
    });
  }
  return conversationMemory.get(userId);
}

// Agregar mensaje a la memoria
function addToMemory(userId, role, content, intent = null) {
  const memory = getConversationMemory(userId);
  memory.messages.push({ role, content, timestamp: Date.now(), intent });
  
  // Mantener solo últimos 20 mensajes
  if (memory.messages.length > 20) {
    memory.messages = memory.messages.slice(-20);
  }
  
  if (intent) memory.lastIntent = intent;
}

// Generar respuesta con OpenAI
async function generateAIResponse(userId, message, intent, config) {
  const memory = getConversationMemory(userId);
  const emotion = detectEmotion(message);
  
  // Guardar emoción en historial
  memory.emotionHistory.push(emotion);
  if (memory.emotionHistory.length > 5) {
    memory.emotionHistory.shift();
  }
  
  // Detectar si debe transferir a humano
  const shouldTransferToHuman = (
    emotion.emotion === 'insulto' ||
    emotion.emotion === 'enojo' && emotion.score >= 3 ||
    emotion.emotion === 'frustracion' && emotion.score >= 2 ||
    memory.emotionHistory.filter(e => e.emotion === 'enojo').length >= 2
  );
  
  if (shouldTransferToHuman) {
    return {
      response: 'Entiendo tu frustración. Voy a transferirte con un agente humano que podrá ayudarte mejor. Escribe *AGENTE* o espera un momento.',
      transferToHuman: true,
      emotion: emotion.emotion
    };
  }
  
  // Construir contexto para OpenAI
  const systemPrompt = `Eres un asistente de atención al cliente llamado ${config.nombreEmpresa || 'nuestra empresa'}. 
    
Información de la empresa:
- Servicios: ${config.servicios || 'Atención al cliente'}
- Horario: ${config.horario || 'Consultar'}
- Ubicación: ${config.ciudad || 'Consultar'}

Tus características:
1. Eres amable, profesional y conversacional
2. Mantienes un tono natural y humano
3. Recuerdas el contexto de la conversación
4. Si no sabes algo, lo admites honestamente
5. Detectas emociones y respondes con empatía
6. Para temas complejos o reclamos, sugieres transferir a un humano

Responde en español, de forma natural y concisa (máximo 2-3 oraciones por respuesta).`;

  // Preparar mensajes para OpenAI
  const messages = [
    { role: 'system', content: systemPrompt },
    ...memory.messages.slice(-10).map(m => ({
      role: m.role === 'user' ? 'user' : 'assistant',
      content: m.content
    })),
    { role: 'user', content: message }
  ];
  
  try {
    const completion = await openai.chat.completions.create({
      model: 'gpt-3.5-turbo',
      messages: messages,
      max_tokens: 150,
      temperature: 0.7,
    });
    
    const response = completion.choices[0].message.content;
    
    // Guardar en memoria
    addToMemory(userId, 'user', message, intent);
    addToMemory(userId, 'assistant', response);
    
    return {
      response: response,
      transferToHuman: false,
      emotion: emotion.emotion,
      aiGenerated: true
    };
    
  } catch (error) {
    console.error('Error OpenAI:', error.message);
    
    // Fallback a respuesta genérica
    return {
      response: 'Entiendo. ¿Podrías darme más detalles para ayudarte mejor?',
      transferToHuman: false,
      emotion: emotion.emotion,
      aiGenerated: false
    };
  }
}

// Limpiar memoria antigua (cada hora)
setInterval(() => {
  const oneHourAgo = Date.now() - (60 * 60 * 1000);
  for (const [userId, memory] of conversationMemory.entries()) {
    if (memory.messages.length > 0 && 
        memory.messages[memory.messages.length - 1].timestamp < oneHourAgo) {
      conversationMemory.delete(userId);
    }
  }
}, 60 * 60 * 1000);

module.exports = {
  generateAIResponse,
  getConversationMemory,
  addToMemory,
  detectEmotion
};

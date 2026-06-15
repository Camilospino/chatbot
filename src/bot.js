const config = require('./config');
const { agendarCita } = require('./citas');

const sessions = new Map();

function getSession(from) {
  if (!sessions.has(from)) {
    sessions.set(from, {
      lastIntent: null,
      history: [],
      context: {},
      messageCount: 0,
      flow: null,
      flowData: {},
      asked: {},
    });
  }
  return sessions.get(from);
}

function updateSession(from, text, intent) {
  const session = getSession(from);
  session.lastIntent = intent;
  session.history.push({ role: 'user', text, time: Date.now() });
  session.messageCount++;
}

function formatWhatsapp(text) {
  return text
    .replace(/#{1,6}\s?/g, '')
    .replace(/\*\*/g, '*')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/`[^`]+`/g, '')
    .replace(/<[^>]+>/g, '')
    .replace(/^\|.*\|$/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .trim();
}

function ensureMaxOneEmoji(text) {
  let kept = 0;
  return text.replace(/(\u00a9|\u00ae|[\u2000-\u3300]|\ud83c[\ud000-\udfff]|\ud83d[\ud000-\udfff]|\ud83e[\ud000-\udfff])/g, (match) => {
    kept++;
    return kept <= 1 ? match : '';
  });
}

function splitLongText(text) {
  const maxLen = 160;
  const parts = [];
  let current = '';
  const sentences = text.split(/(?<=[.!?])\s+/);
  for (const s of sentences) {
    if ((current + ' ' + s).trim().length > maxLen && current.length > 0) {
      parts.push(current.trim());
      current = s;
    } else {
      current = current ? current + ' ' + s : s;
    }
  }
  if (current.trim()) parts.push(current.trim());
  return parts.length ? parts : [text];
}

function detectIntent(text) {
  const t = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  const intents = {
    SALUDO: /\b(hola|buenos dias|buenas tardes|buenas noches|hey|saludos|que tal|como estas|buenas|hi|hello|que hay|como te va|como va todo)\b/,
    PRECIOS: /\b(precio|cuanto cuesta|valor|tarifa|cuanto vale|cotizar|cotizacion|costo|cuanto es|cuanto sale|barato|caro|descuento|promo|oferta|rebaja)\b/,
    PEDIDOS: /\b(domicilio|domicilios|envio|entrega|pedido|hacen domicilios|hacen envios|quiero pedir|quiero ordenar|quiero comprar|quiero reservar|hago pedido|me mandan|me traen|disponible|hay en stock|stock)\b/,
    HORARIO: /\b(hora|horario|horarios|a que hora|cuando abren|cuando cierran|que dias|hasta que hora|abren hoy|fin de semana|domingo|festivo|sabado)\b/,
    UBICACION: /\b(ubicacion|donde quedan|direccion|cobertura|ciudad|zona|barrio|cubren|donde estan|local|sede|punto de venta|mapa|como llegar|donde estan ubicados)\b/,
    AGENDAR: /\b(agendar|cita|reservar|reserva|calendario|programar|quiero una cita|quiero agendar|agendame|disponibilidad|quiero reservar una cita|necesito una cita)\b/,
    AGENTE: /\b(agente|humano|soporte|asesor|representante|persona real|quiero hablar con alguien|atencion|llamada|me comunico|quiero hablar|necesito ayuda de alguien|atendeme)\b/,
    AGRADECIMIENTO: /\b(gracias|perfecto|ok|listo|excelente|grac|thanks|thx|genial|super|muy amable|te lo agradezco|mil gracias|muchas gracias)\b/,
    DESPEDIDA: /\b(adios|chao|hasta luego|nos vemos|bye|hasta pronto|cuidate|que estes bien|nos hablamos|hasta manana)\b/,
    INSULTO: /\b(maldito|estupido|imbecil|idiota|no sirves|mierda|puta|marica|maldita|gil|bobo|pesado|inutil|estupida|huevon|maricon)\b/,
    SERVICIOS: /\b(servicios|que hacen|que ofrecen|que venden|que productos|catalogo|menu|lista|opciones|que tienen|actividades|que servicios)\b/,
    PAGO: /\b(pago|metodo de pago|tarjeta|efectivo|transferencia|nequi|daviplata|pse|cuotas|financiacion|como pago)\b/,
    CALIDAD: /\b(calidad|garantia|devolucion|reclamo|queja|problema|defectuoso|no funciona|malo|mal|insatisfecho|devolver)\b/,
    COMPRA: /\b(comprar|quiero comprar|me interesa|me conviene|lo quiero|lo llevo|me lo quedo|ordenar)\b/,
  };

  for (const [intentName, regex] of Object.entries(intents)) {
    if (regex.test(t)) return intentName;
  }
  return 'CONVERSACION';
}

function pickOne(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function buildResponse(intent, session, text, from) {
  const c = config;
  const responses = [];
  const count = session.messageCount;

  const add = (...msgs) => {
    for (const m of msgs) {
      if (m) {
        const parts = splitLongText(m);
        responses.push(...parts);
      }
    }
  };

  // Flujo de agendamiento
  if (session.flow === 'agendar') {
    const step = session.flowData.step;

    if (step === 'nombre') {
      session.flowData.nombre = text.trim();
      session.flowData.step = 'fecha';
      add(`Perfecto ${session.flowData.nombre}.`);
      add(`¿Para que dia quieres la cita?`);
      return responses;
    }

    if (step === 'fecha') {
      session.flowData.fecha = text.trim();
      session.flowData.step = 'hora';
      add(`Entendido.`);
      add(`¿A que hora te queda mejor?`);
      return responses;
    }

    if (step === 'hora') {
      session.flowData.hora = text.trim();
      session.flowData.step = 'confirmar';
      add(`Resumen:`);
      add(`Nombre: ${session.flowData.nombre}\nFecha: ${session.flowData.fecha}\nHora: ${session.flowData.hora}`);
      add(`¿Todo bien? Escribe *si* para confirmar.`);
      return responses;
    }

    if (step === 'confirmar') {
      const lower = text.toLowerCase();
      if (/\b(si|sii|sip|claro|dale|ok|vale|bueno|perfecto|confirmo)\b/.test(lower)) {
        try {
          agendarCita({
            nombre: session.flowData.nombre,
            fecha: session.flowData.fecha,
            hora: session.flowData.hora,
            telefono: from.replace('@c.us', ''),
          });
          add(`Listo. Te agende para el ${session.flowData.fecha} a las ${session.flowData.hora}.`);
          add(`Te contactamos pronto para confirmar.`);
        } catch (e) {
          add(`Hubo un error guardando la cita.`);
          add(`Escribe *AGENTE* y te ayudamos.`);
        }
      } else {
        add(`No hay problema.`);
        add(`¿Quieres volver a intentarlo?`);
      }
      session.flow = null;
      session.flowData = {};
      return responses;
    }
  }

  // Si en conversacion normal detectan agendar, iniciar flujo
  if (intent === 'AGENDAR' && !session.flow) {
    session.flow = 'agendar';
    session.flowData = { step: 'nombre' };
    add(pickOne([
      'Dale, te agendo.',
      'Perfecto, vamos a agendar.',
      'Claro, dime.',
    ]));
    add(`¿Como te llamas?`);
    return responses;
  }

  switch (intent) {
    case 'SALUDO':
      if (count <= 1) {
        add(`Hola. Soy el asistente de *${c.nombreEmpresa}*.`);
        add(`¿En que te ayudo?`);
      } else {
        add(pickOne(['Hola de nuevo.', 'Hey.', 'Hola.']));
        add(`¿Que necesitas?`);
      }
      break;

    case 'PRECIOS':
      if (c.precios && c.precios !== 'Consulta directa') {
        add(`Te cuento: ${c.precios}`);
      } else {
        add(`Los precios varian. Depende de lo que busques.`);
      }
      add(`¿Te interesa algo en particular?`);
      break;

    case 'PEDIDOS':
      add(pickOne([
        `Si, hacemos envios en ${c.ciudadZona}.`,
        `Claro, cubrimos toda ${c.ciudadZona}.`,
      ]));
      add(`¿Que necesitas?`);
      break;

    case 'HORARIO':
      add(`Atendemos ${c.horario}.`);
      break;

    case 'UBICACION':
      add(`Estamos en ${c.ciudadZona}.`);
      if (c.url) add(`Mas info: ${c.url}`);
      break;

    case 'AGENTE':
      session.flow = null;
      session.flowData = {};
      add(pickOne([
        'Dame un momento.',
        'Entendido.',
        'Te conecto.',
      ]));
      if (c.numeroDirecto) add(`Tambien puedes llamar al ${c.numeroDirecto}`);
      break;

    case 'AGRADECIMIENTO':
      add(pickOne(['De nada.', 'Con gusto.', 'Para eso estamos.']));
      if (count < 5) add(`¿Algo mas?`);
      break;

    case 'DESPEDIDA':
      add(pickOne(['Chao.', 'Nos vemos.', 'Cuidate.']));
      break;

    case 'INSULTO':
      add(`Entiendo que puedes estar molesto.`);
      add(`Escribe *AGENTE* y te conectamos.`);
      break;

    case 'SERVICIOS':
      if (c.servicios) {
        add(`Ofrecemos: ${c.servicios}`);
      } else {
        add(`Te paso con alguien que te cuenta todo.`);
      }
      add(`¿Te interesa algo?`);
      break;

    case 'PAGO':
      add(`Aceptamos varios metodos de pago.`);
      add(`¿Quieres que te pase con un agente para confirmar?`);
      break;

    case 'CALIDAD':
      add(`Lamento escuchar eso.`);
      add(`Escribe *AGENTE* y te ayudamos a resolverlo.`);
      break;

    case 'COMPRA':
      add(pickOne([
        `Dale, avanzamos.`,
        `Perfecto.`,
        `Listo.`,
      ]));
      add(`¿Quieres que te ayude a agendarlo o hacer el pedido?`);
      break;

    case 'CONVERSACION':
    default:
      const lowerText = text.toLowerCase();

      if (/\b(si|sii|sip|claro|dale|va|ok|vale|bueno|perfecto)\b/.test(lowerText)) {
        add(pickOne(['Dale.', 'Listo.', 'Perfecto.']));
        add(`¿Que necesitas exactamente?`);
      } else if (/\b(no|nop|noo|nel|paso|todavia no)\b/.test(lowerText)) {
        add(pickOne(['No hay problema.', 'Entiendo.', 'Dale, cuando quieras.']));
      } else if (/\b(como|que es|para que|por que|donde|cuando|quien)\b/.test(lowerText)) {
        add(pickOne([
          `Buena pregunta. En ${c.nombreEmpresa} manejamos eso.`,
          `Depende de lo que busques exactamente.`,
        ]));
        add(`¿Quieres que te conecte con alguien?`);
      } else if (/\b(puede|podria|seria posible|me ayudas|me puedes)\b/.test(lowerText)) {
        add(pickOne(['Claro.', 'Dale.', 'Si, dime.']));
      } else if (text.length < 10) {
        add(pickOne(['Dime.', 'Te escucho.', 'Cuentame.']));
        add(`¿En que te ayudo?`);
      } else {
        add(pickOne([
          `Interesante. ¿Te gustaria que te ayude a agendar o hacer un pedido?`,
          `Claro. ¿Quieres que te conecte con alguien del equipo?`,
          `Entiendo. ¿Necesitas una cita o prefieres hablar con alguien?`,
        ]));
        if (count >= 2) {
          add(`Escribe *AGENTE* si prefieres hablar con alguien.`);
        }
      }
      break;
  }

  return responses;
}

function handleMessage(from, text) {
  const session = getSession(from);
  const intent = detectIntent(text);
  updateSession(from, text, intent);

  if (intent === 'AGENTE') {
    session.flow = null;
    session.flowData = {};
  }

  const rawMessages = buildResponse(intent, session, text, from);

  const finalMessages = rawMessages.map(m => {
    let formatted = formatWhatsapp(m);
    return ensureMaxOneEmoji(formatted);
  }).filter(m => m.length > 0 && m.length <= 300);

  return finalMessages.slice(0, 3);
}

module.exports = { handleMessage };


const fs = require('fs');
const path = require('path');

const CITAS_FILE = path.join(__dirname, '..', 'citas.json');

function loadCitas() {
  try {
    if (fs.existsSync(CITAS_FILE)) {
      return JSON.parse(fs.readFileSync(CITAS_FILE, 'utf8'));
    }
  } catch (e) {
    console.error('Error leyendo citas:', e.message);
  }
  return [];
}

function saveCitas(citas) {
  try {
    fs.writeFileSync(CITAS_FILE, JSON.stringify(citas, null, 2));
  } catch (e) {
    console.error('Error guardando citas:', e.message);
  }
}

function agendarCita({ nombre, fecha, hora, telefono }) {
  const citas = loadCitas();
  const cita = {
    id: Date.now().toString(36) + Math.random().toString(36).substr(2, 5),
    nombre,
    fecha,
    hora,
    telefono,
    creada: new Date().toISOString(),
    estado: 'pendiente',
  };
  citas.push(cita);
  saveCitas(citas);
  return cita;
}

function getCitasByPhone(phone) {
  return loadCitas().filter(c => c.telefono === phone);
}

module.exports = { agendarCita, getCitasByPhone, loadCitas };

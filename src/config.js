module.exports = {
  nombreEmpresa: process.env.NOMBRE_EMPRESA || 'Mi Empresa',
  servicios: process.env.SERVICIOS || '',
  precios: process.env.PRECIOS || '',
  ciudadZona: process.env.CIUDAD_O_ZONA || '',
  horario: process.env.HORARIO || '',
  url: process.env.URL || '',
  numeroDirecto: process.env.NUMERO_DIRECTO || '',
  linkCalendario: process.env.LINK_CALENDARIO || '',
  port: process.env.PORT || 3000,
};

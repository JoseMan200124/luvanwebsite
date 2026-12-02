// src/utils/attendanceReportFormat.js
// Helpers puros del reporte PDF de asistencia (sin jsPDF, para poder probarlos).
import moment from 'moment-timezone';
import { DEFAULT_SCHEDULE_CODES, getScheduleLabel } from './scheduleConfig';

// Mismo límite que el backend (luvanbackend/services/attendanceReportService.js): la web lo usa para avisar antes de pedir.
export const MAX_MESES_REPORTE = 3;

export const TEXTO_LIMITE_REPORTE = `El reporte PDF admite hasta ${MAX_MESES_REPORTE} meses por descarga. Si necesitas un período más largo, descárgalo por tramos de hasta ${MAX_MESES_REPORTE} meses (por ejemplo, de trimestre en trimestre).`;

// null si el rango sirve para el reporte; 'FALTAN_FECHAS' si no hay dos fechas válidas en orden;
// 'RANGO_EXCEDIDO' si pasa de MAX_MESES_REPORTE meses contados desde la fecha inicial.
export const validarRangoReporte = (desde, hasta) => {
    const inicio = moment.utc(String(desde ?? ''), 'YYYY-MM-DD', true);
    const fin = moment.utc(String(hasta ?? ''), 'YYYY-MM-DD', true);
    if (!inicio.isValid() || !fin.isValid() || fin.isBefore(inicio)) {
        return 'FALTAN_FECHAS';
    }
    return fin.isAfter(inicio.clone().add(MAX_MESES_REPORTE, 'months')) ? 'RANGO_EXCEDIDO' : null;
};

export const DIAS_SEMANA = {
    monday: 'Lunes',
    tuesday: 'Martes',
    wednesday: 'Miércoles',
    thursday: 'Jueves',
    friday: 'Viernes',
    saturday: 'Sábado',
    sunday: 'Domingo',
};

export const formatearNumero = (valor) => (Number(valor) || 0).toLocaleString('en-US');

// Nivel de asistencia con los mismos cortes que los chips de la tabla de la pantalla: 90 o más, 70 o más, menos de 70.
export const colorAsistencia = (porcentajeAsistencia) => {
    if (porcentajeAsistencia >= 90) {
        return 'alta';
    }
    return porcentajeAsistencia >= 70 ? 'media' : 'baja';
};

const porcentaje = (presentes, total) => (total > 0 ? Math.round((presentes / total) * 1000) / 10 : 0);

// Mismo alumno aunque cambien mayúsculas, tildes o espacios entre viajes.
const claveAlumno = (nombre) => String(nombre ?? '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .join(' ');

// Totales del reporte para la hoja de resumen.
// - "marcas" son las marcas de asistencia: cada alumno marcado presente o ausente en cada viaje, así que un alumno
//   que viaja varios días suma varias marcas (marcas = presentes + ausentes). No es el número de registros de
//   asistencia de la pantalla: ese registro es el viaje completo (la tarjeta "Total registros" cuenta viajes).
//   Presentes, ausentes y porcentaje se calculan sobre marcas.
// - "alumnosDistintos" cuenta a cada alumno una sola vez en el período (por nombre); "alumnosConAusencias", los que
//   faltaron al menos una vez. En el total, un alumno que va en dos rutas cuenta una vez, así que no es la suma de las filas.
// Los viajes sin ruta van al final.
export const resumirReporte = (report) => {
    const dias = report?.days || [];
    const rutas = new Map();
    const distintos = new Set();
    const conAusencias = new Set();
    let viajes = 0;
    let marcas = 0;
    let presentes = 0;

    dias.forEach((dia) => {
        (dia.trips || []).forEach((viaje) => {
            const total = Number(viaje.totalAlumnos) || 0;
            const presentesViaje = Number(viaje.alumnosPresentes) || 0;
            const ruta = viaje.routeNumber || null;
            if (!rutas.has(ruta)) {
                rutas.set(ruta, { ruta, viajes: 0, distintos: new Set(), marcas: 0, presentes: 0 });
            }
            const acumulado = rutas.get(ruta);
            acumulado.viajes += 1;
            acumulado.marcas += total;
            acumulado.presentes += presentesViaje;
            (viaje.students || []).forEach((alumno) => {
                const clave = claveAlumno(alumno.name);
                if (!clave) {
                    return;
                }
                acumulado.distintos.add(clave);
                distintos.add(clave);
                if (!alumno.present) {
                    conAusencias.add(clave);
                }
            });
            viajes += 1;
            marcas += total;
            presentes += presentesViaje;
        });
    });

    const porRuta = [...rutas.values()]
        .sort((a, b) => {
            if (a.ruta === null || b.ruta === null) {
                return (a.ruta === null) - (b.ruta === null);
            }
            return String(a.ruta).localeCompare(String(b.ruta), 'es', { numeric: true });
        })
        .map(({ distintos: alumnosRuta, ...r }) => ({
            ...r,
            alumnosDistintos: alumnosRuta.size,
            ausentes: Math.max(r.marcas - r.presentes, 0),
            porcentaje: porcentaje(r.presentes, r.marcas),
        }));

    return {
        dias: dias.length,
        viajes,
        rutas: porRuta.filter((r) => r.ruta !== null).length,
        marcas,
        presentes,
        ausentes: Math.max(marcas - presentes, 0),
        porcentaje: porcentaje(presentes, marcas),
        alumnosDistintos: distintos.size,
        alumnosConAusencias: conAusencias.size,
        porRuta,
    };
};

// Horarios del colegio (los que se configuran en el colegio: código, nombre y hora de salida) listos para el reporte.
// Entrada: el arreglo `schedules` del colegio [{ code, name, times: ['07:00' | 'N/A'] }]. Salida: Map código -> { nombre, hora, minutos }.
// "nombre" es el que se le dio al horario; si quedó el nombre automático ("HORARIO AM") se usa un nombre legible
// (Mañana, Mediodía, Tarde...) y, si el código es propio, el código mismo. "minutos" es null cuando no hay hora.
const esNombreAutomatico = (nombre, codigo) => String(nombre ?? '').trim().toUpperCase() === `HORARIO ${codigo}`;

const normalizarHorario = (codigo, nombre, hora) => {
    const nombreGuardado = String(nombre ?? '').trim();
    const minutos = minutosDeHora(hora);
    return {
        nombre: nombreGuardado && !esNombreAutomatico(nombreGuardado, codigo) ? nombreGuardado : '',
        hora: minutos === null ? '' : String(hora).trim(),
        minutos,
    };
};

export const construirHorarios = (schedules = []) => {
    const horarios = new Map();
    (Array.isArray(schedules) ? schedules : []).forEach((horario) => {
        const codigo = String(horario?.code ?? '').trim().toUpperCase();
        if (!codigo) {
            return;
        }
        horarios.set(codigo, normalizarHorario(codigo, horario?.name, Array.isArray(horario?.times) ? horario.times[0] : horario?.time));
    });
    return horarios;
};

// Horario de un viaje: el que se guardó al registrarlo (viaje.horario: nombre y hora de salida de ese momento) y, en
// los registros anteriores a esa foto, el actual del colegio. Devuelve { nombre, hora, minutos } o undefined.
export const horarioDeViaje = (viaje, horarios) => {
    const codigo = String(viaje?.schedule ?? '').trim().toUpperCase();
    if (viaje?.horario) {
        return normalizarHorario(codigo, viaje.horario.nombre, viaje.horario.hora);
    }
    return horarios?.get(codigo);
};

// Nombre con el que se muestra el horario de un viaje: el asignado al horario en el colegio; si no tiene,
// el nombre conocido del código (Mañana, Mediodía, Tarde, Extracurricular) y, si tampoco, "Horario <código>".
export const nombreHorario = (viaje, horarios) => {
    const codigo = String(viaje?.schedule ?? '').trim().toUpperCase();
    if (!codigo) {
        return '';
    }
    return horarioDeViaje(viaje, horarios)?.nombre || getScheduleLabel(codigo);
};

// Orden de los viajes dentro de un día: por ruta (alfanumérica natural: 2 antes que 10, "1A" tras "1") y, dentro de
// cada ruta, por la hora de salida del horario (la de ese momento si el viaje tiene foto; si no, la actual del colegio),
// de la más temprana a la más tardía. Los horarios sin hora (o que ya no existen en el colegio) van al final de la
// ruta, con el orden habitual del sistema (AM, MD, PM, EX) y luego por código. Los viajes sin ruta van al final del
// día. No modifica el arreglo recibido.
const posicionHorario = (viaje, horarios) => {
    const clave = String(viaje?.schedule ?? '').trim().toUpperCase();
    if (!clave) {
        return [2, 0, ''];
    }
    const minutos = horarioDeViaje(viaje, horarios)?.minutos;
    if (minutos !== null && minutos !== undefined) {
        return [0, minutos, clave];
    }
    const indice = DEFAULT_SCHEDULE_CODES.indexOf(clave);
    return indice >= 0 ? [1, indice, clave] : [1, DEFAULT_SCHEDULE_CODES.length, clave];
};

const compararHorarios = (viajeA, viajeB, horarios) => {
    const [grupoA, valorA, claveA] = posicionHorario(viajeA, horarios);
    const [grupoB, valorB, claveB] = posicionHorario(viajeB, horarios);
    return (grupoA - grupoB) || (valorA - valorB) || claveA.localeCompare(claveB, 'es', { numeric: true });
};

const compararRutas = (a, b) => {
    const rutaA = a ? String(a).trim() : '';
    const rutaB = b ? String(b).trim() : '';
    if (!rutaA !== !rutaB) {
        return rutaA ? -1 : 1;
    }
    return rutaA.localeCompare(rutaB, 'es', { numeric: true });
};

export const ordenarViajes = (viajes = [], horarios = new Map()) => [...viajes].sort(
    (a, b) => compararRutas(a.routeNumber, b.routeNumber) || compararHorarios(a, b, horarios),
);

// Cuadrícula compacta de un día: una fila por ruta y una columna por horario (los horarios que hubo ese día, en orden de
// hora de salida). Cada celda es presentes y total de esa ruta en ese horario (null si no hubo viaje); cada fila
// trae también el total de la ruta en el día. Las rutas van en el mismo orden que el detalle.
export const resumirDia = (dia, horarios = new Map()) => {
    const viajes = dia?.trips || [];
    // Un viaje representante por horario (el primero de ese día): da el nombre y la hora de la columna.
    const porCodigo = new Map();
    viajes.forEach((viaje) => {
        const codigo = String(viaje.schedule ?? '').trim().toUpperCase();
        if (!porCodigo.has(codigo)) {
            porCodigo.set(codigo, viaje);
        }
    });
    const codigos = [...porCodigo.keys()].sort((a, b) => compararHorarios(porCodigo.get(a), porCodigo.get(b), horarios));
    const filas = new Map();
    viajes.forEach((viaje) => {
        const ruta = viaje.routeNumber ? String(viaje.routeNumber).trim() : '';
        if (!filas.has(ruta)) {
            filas.set(ruta, { ruta, celdas: new Map(), presentes: 0, total: 0 });
        }
        const fila = filas.get(ruta);
        const codigo = String(viaje.schedule ?? '').trim().toUpperCase();
        const celda = fila.celdas.get(codigo) || { presentes: 0, total: 0 };
        celda.presentes += Number(viaje.alumnosPresentes) || 0;
        celda.total += Number(viaje.totalAlumnos) || 0;
        fila.celdas.set(codigo, celda);
        fila.presentes += Number(viaje.alumnosPresentes) || 0;
        fila.total += Number(viaje.totalAlumnos) || 0;
    });
    return {
        columnas: codigos.map((codigo) => ({ codigo, nombre: nombreHorario(porCodigo.get(codigo), horarios), hora: horarioDeViaje(porCodigo.get(codigo), horarios)?.hora || '' })),
        filas: [...filas.values()]
            .sort((a, b) => compararRutas(a.ruta, b.ruta))
            .map((fila) => ({
                ruta: fila.ruta,
                celdas: codigos.map((codigo) => fila.celdas.get(codigo) || null),
                presentes: fila.presentes,
                total: fila.total,
                porcentaje: porcentaje(fila.presentes, fila.total),
            })),
    };
};

const fechaUi = (iso) => String(iso || '').split('-').reverse().join('/');

// Filtros con los que se generó el reporte, como filas [filtro, valor] para la hoja de resumen.
// Un filtro que no se usó dice "Todos/Todas" para que quede claro que no se acotó por él.
export const describirFiltros = ({ ciclo, colegio, placa, ruta, horario, desde, hasta }) => [
    ['Ciclo escolar', ciclo || 'Todos los ciclos'],
    ['Colegio', colegio || '—'],
    ['Placa', placa || 'Todas'],
    ['Ruta', ruta || 'Todas'],
    ['Horario', horario || 'Todos'],
    ['Rango de fechas', `${fechaUi(desde)} al ${fechaUi(hasta)}`],
];

export const minutosDeHora = (texto) => {
    const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(String(texto ?? '').trim());
    if (!match) {
        return null;
    }
    return (Number.parseInt(match[1], 10) * 60) + Number.parseInt(match[2], 10);
};

const compararNombre = (a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'es');

export const ordenarAlumnosPorParada = (students = []) => [...students].sort((a, b) => {
    const ma = minutosDeHora(a.stopTime);
    const mb = minutosDeHora(b.stopTime);
    if (ma === null && mb === null) {
        return compararNombre(a, b);
    }
    if (ma === null) {
        return 1;
    }
    if (mb === null) {
        return -1;
    }
    return (ma - mb) || compararNombre(a, b);
});

// Solo letras y números sin tildes, separados por "_" (sin guiones bajos al inicio, al final ni repetidos).
const limpiar = (texto) => String(texto || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^A-Za-z0-9-]+/g, '_')
    .split('_')
    .filter(Boolean)
    .join('_');

export const nombreArchivoReporte = (schoolName, startDate, endDate) => {
    const partes = ['asistencia', limpiar(schoolName) || 'colegio', limpiar(startDate), limpiar(endDate)].filter(Boolean);
    return `${partes.join('_')}.pdf`;
};

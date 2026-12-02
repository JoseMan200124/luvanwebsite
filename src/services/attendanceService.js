// services/attendanceService.js
import api from '../utils/axiosConfig';

// Query string sin los filtros vacíos.
const toQueryString = (filters = {}) => {
    const params = new URLSearchParams();
    Object.keys(filters).forEach(key => {
        if (filters[key] !== undefined && filters[key] !== null && filters[key] !== '') {
            params.append(key, filters[key]);
        }
    });
    return params.toString();
};

/**
 * Obtener asistencias registradas con filtros
 * @param {Object} filters - Filtros para la consulta
 * @param {number} filters.schoolId - ID del colegio
 * @param {number} filters.busId - ID del bus
 * @param {string} filters.startDate - Fecha inicial (YYYY-MM-DD)
 * @param {string} filters.endDate - Fecha final (YYYY-MM-DD)
 * @param {string} filters.schedule - Horario (AM, MD, PM, EX)
 * @param {number} filters.page - Página
 * @param {number} filters.limit - Registros por página
 */
export const getAttendances = async (filters = {}) => {
    const response = await api.get(`/monitora/asistencia?${toQueryString(filters)}`);
    return response.data;
};

/**
 * Obtener detalles de una asistencia específica con lista de estudiantes
 * @param {number} id - ID del registro de asistencia
 */
export const getAttendanceDetails = async (id) => {
    const response = await api.get(`/monitora/asistencia/${id}`);
    return response.data;
};

/**
 * Reporte de asistencia de alumnos para el PDF: todos los registros de los filtros, agrupados por día.
 * @param {Object} filters - schoolId (obligatorio), startDate, endDate, plate, routeNumber, schedule, cicloEscolarId
 */
export const getAttendanceReport = async (filters = {}) => {
    const response = await api.get(`/monitora/asistencia/reporte?${toQueryString(filters)}`);
    return response.data;
};

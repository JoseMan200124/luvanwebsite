// src/pages/ScheduleSlotHistoryPage.jsx
import React, { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Box, Card, CardContent, Chip, CircularProgress, Paper, Table, TableBody, TableCell, TableRow, Typography } from '@mui/material';
import useRegisterPageRefresh from '../hooks/useRegisterPageRefresh';
import useFilters from '../hooks/useFilters';
import useTableState from '../hooks/useTableState';
import FilterBar from '../components/filters/FilterBar';
import { F } from '../components/filters/filterFields';
import PageContainer from '../components/layout/PageContainer';
import PageHeader from '../components/layout/PageHeader';
import { MODULE_GROUPS } from '../components/layout/moduleGroups';
import AppTableContainer from '../components/table/AppTableContainer';
import AppTablePagination from '../components/table/AppTablePagination';
import SortableTableHead from '../components/table/SortableTableHead';
import { loadCatalog } from '../services/catalogStore';
import api from '../utils/axiosConfig';
import { getClientSchoolId } from '../utils/clientValue';
import { getCicloEscolarFilterParams } from '../utils/cicloEscolarFilterParams';
import { EMPTY_VALUE, formatDateTime } from '../utils/dateFormat';

const CHANGE_TYPE_LABELS = { created: 'Creada', updated: 'Modificada', deleted: 'Eliminada' };
const CHANGE_TYPE_COLORS = { created: 'success', updated: 'warning', deleted: 'error' };
const ORIGIN_LABELS = {
    modal: 'Horario del estudiante',
    masiva: 'Carga masiva',
    alumno_baja: 'Baja del alumno',
    familia_eliminada: 'Familia eliminada',
    franja_colegio: 'Cambio de horarios del colegio',
    franja_ruta: 'Cambio de horarios de la ruta',
};
const DIAS = { monday: 'Lun', tuesday: 'Mar', wednesday: 'Mié', thursday: 'Jue', friday: 'Vie' };
const CAMPOS = [
    ['Horario', (v) => [v.scheduleCode, v.scheduleTime].filter(Boolean).join(' ')],
    ['Ruta', (v) => v.routeNumber],
    ['Hora', (v) => v.time],
    ['Nota', (v) => v.note],
    ['Días', (v) => (v.days || []).map((d) => DIAS[d] || d).join(', ')],
];

const COLUMNS = [
    { id: 'fecha', label: 'Fecha y hora' },
    { id: 'tipo', label: 'Tipo de cambio' },
    { id: 'alumno', label: 'Alumno y familia' },
    { id: 'colegio', label: 'Colegio y ruta' },
    { id: 'cambio', label: 'Cambio' },
    { id: 'origen', label: 'Origen' },
    { id: 'quien', label: 'Quién' },
];

const valorJson = (v) => {
    if (typeof v !== 'string') {
        return v;
    }
    try {
        return JSON.parse(v);
    } catch {
        return null;
    }
};

// Altas y bajas muestran la parada completa; las modificaciones, solo lo que cambió.
const Cambio = ({ record }) => {
    const antes = valorJson(record.previousValue);
    const despues = valorJson(record.newValue);
    const filas = CAMPOS
        .map(([label, leer]) => ({ label, a: antes ? leer(antes) || '' : null, d: despues ? leer(despues) || '' : null }))
        .filter(({ a, d }) => (antes && despues ? a !== d : a || d));
    return filas.map(({ label, a, d }) => (
        <Typography key={label} variant="body2">
            <strong>{label}:</strong>{' '}
            {a !== null && <Box component="span" sx={{ color: 'error.dark', textDecoration: 'line-through' }}>{a || EMPTY_VALUE}</Box>}
            {a !== null && d !== null && ' → '}
            {d !== null && <Box component="span" sx={{ color: 'success.dark' }}>{d || EMPTY_VALUE}</Box>}
        </Typography>
    ));
};

const ScheduleSlotHistoryPage = () => {
    const [searchParams] = useSearchParams();
    const [history, setHistory] = useState([]);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState(null);
    const [schools, setSchools] = useState([]);
    const table = useTableState();
    const { page, rowsPerPage } = table;

    // El alumno solo llega por el enlace "Ver historial": se muestra como filtro que se puede quitar.
    const alumno = searchParams.get('student');
    const [alumnoInicial] = useState(alumno);
    const [alumnoId, ...alumnoNombre] = String(alumnoInicial || '').split('~');

    const filters = useFilters({
        fields: [
            F.cycle(),
            F.client({ schools, label: 'Colegio' }),
            ...(alumnoInicial ? [F.autocomplete('student', { label: 'Alumno', minChars: 0, options: [{ value: alumnoId, label: alumnoNombre.join('~') }] })] : []),
            F.search('search', { label: 'Alumno o familia' }),
            F.search('route', { label: 'Ruta', width: 'sm' }),
            F.select('changeType', { label: 'Tipo de cambio', options: CHANGE_TYPE_LABELS }),
            F.select('origin', { label: 'Origen', options: ORIGIN_LABELS }),
            F.dateRange('dates'),
        ],
        onApplied: table.resetPage,
    });
    const { cycle, client, search, route, changeType, origin, dates } = filters.applied;
    const schoolId = getClientSchoolId(client);
    const studentId = filters.applied.student?.value || '';
    const draftCycle = filters.draft.cycle;

    const fetchHistory = useCallback(async () => {
        setLoading(true);
        setError(null);
        try {
            const { data } = await api.get('/schedule-slot-history', {
                params: {
                    page: page + 1,
                    limit: rowsPerPage,
                    ...getCicloEscolarFilterParams(cycle),
                    ...(schoolId ? { schoolId } : {}),
                    ...(studentId ? { studentId } : {}),
                    ...(search ? { search } : {}),
                    ...(route ? { routeNumber: route } : {}),
                    ...(changeType ? { changeType } : {}),
                    ...(origin ? { origin } : {}),
                    ...(dates.from ? { startDate: dates.from } : {}),
                    ...(dates.to ? { endDate: dates.to } : {}),
                },
            });
            setHistory(data.history || []);
            setTotal(data.total || 0);
        } catch (err) {
            console.error('Error al cargar el historial de paradas:', err);
            setError(err.response?.data?.message || 'Error al cargar el historial');
        } finally {
            setLoading(false);
        }
    }, [page, rowsPerPage, cycle, schoolId, studentId, search, route, changeType, origin, dates.from, dates.to]);

    const fetchSchools = useCallback(async () => {
        try {
            setSchools(await loadCatalog('schools', { ...getCicloEscolarFilterParams(draftCycle), includeArchived: true }));
        } catch (err) {
            console.error('Error cargando colegios:', err);
        }
    }, [draftCycle]);

    useEffect(() => { fetchHistory(); }, [fetchHistory]);
    useEffect(() => { fetchSchools(); }, [fetchSchools]);

    const refresh = useCallback(() => Promise.all([fetchHistory(), fetchSchools()]), [fetchHistory, fetchSchools]);
    useRegisterPageRefresh(refresh, [refresh]);

    return (
        <PageContainer width="xl">
            <PageHeader eyebrow={MODULE_GROUPS.clientes} title="Historial de Paradas" />
            <FilterBar {...filters.barProps} loading={loading} />
            {error && <Alert severity="error" sx={{ mb: 2 }} onClose={() => setError(null)}>{error}</Alert>}
            <Card>
                <CardContent>
                    {loading ? (
                        <Box sx={{ display: 'flex', justifyContent: 'center', p: 4 }}><CircularProgress /></Box>
                    ) : (
                        <>
                            <AppTableContainer component={Paper} variant="outlined">
                                <Table sx={{ minWidth: 1100 }}>
                                    <SortableTableHead columns={COLUMNS} cellSx={{ fontWeight: 700 }} rowSx={{ bgcolor: 'grey.100' }} />
                                    <TableBody>
                                        {history.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={COLUMNS.length} align="center" sx={{ py: 6 }}>
                                                    <Typography color="text.secondary">No hay cambios registrados para los filtros seleccionados</Typography>
                                                </TableCell>
                                            </TableRow>
                                        )}
                                        {history.map((record) => {
                                            const valor = valorJson(record.newValue) || valorJson(record.previousValue) || {};
                                            return (
                                                <TableRow key={record.id} hover>
                                                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDateTime(record.createdAt, { utc: true })}</TableCell>
                                                    <TableCell>
                                                        <Chip size="small" label={CHANGE_TYPE_LABELS[record.changeType] || record.changeType} color={CHANGE_TYPE_COLORS[record.changeType] || 'default'} />
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2" fontWeight={700}>{record.studentName || 'Alumno eliminado'}</Typography>
                                                        <Typography variant="caption" color="text.secondary">{record.familyLastName || ''}</Typography>
                                                    </TableCell>
                                                    <TableCell>
                                                        <Typography variant="body2">{valor.schoolName || EMPTY_VALUE}</Typography>
                                                        <Typography variant="caption" color="text.secondary">{record.routeNumber ? `Ruta ${record.routeNumber}` : ''}</Typography>
                                                    </TableCell>
                                                    <TableCell sx={{ maxWidth: 360 }}><Cambio record={record} /></TableCell>
                                                    <TableCell>{ORIGIN_LABELS[record.origin] || record.origin}</TableCell>
                                                    <TableCell>{record.changedByName || (record.changedBy ? EMPTY_VALUE : 'Sistema')}</TableCell>
                                                </TableRow>
                                            );
                                        })}
                                    </TableBody>
                                </Table>
                            </AppTableContainer>
                            <AppTablePagination count={total} {...table.paginationProps} />
                        </>
                    )}
                </CardContent>
            </Card>
        </PageContainer>
    );
};

export default ScheduleSlotHistoryPage;

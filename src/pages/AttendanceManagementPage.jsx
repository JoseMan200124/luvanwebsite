// src/pages/AttendanceManagementPage.jsx

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
    Paper,
    Typography,
    Table,
    TableBody,
    TableCell,
    TableRow,
    CircularProgress,
    Box,
    Grid,
    Card,
    CardContent,
    Chip,
    List,
    ListItem,
    ListItemIcon,
    ListItemText,
    Divider,
    Alert,
} from '@mui/material';
import {
    Visibility as VisibilityIcon,
    CheckCircle as CheckCircleIcon,
    Cancel as CancelIcon,
} from '@mui/icons-material';
import useRegisterPageRefresh from '../hooks/useRegisterPageRefresh';
import { getAttendances, getAttendanceDetails, getAttendanceReport } from '../services/attendanceService';
import api from '../utils/axiosConfig';
import { getScheduleLabel, getScheduleColor, DEFAULT_SCHEDULE_CODES, getScheduleCodesFromSchool } from '../utils/scheduleConfig';
import { getCicloEscolarFilterParams, ALL_CYCLES_VALUE } from '../utils/cicloEscolarFilterParams';
import { getCiclosEscolares, getCicloEscolarOptionLabel } from '../services/cicloEscolarService';
import { getClientSchoolId } from '../utils/clientValue';
import FilterBar from '../components/filters/FilterBar';
import useFilters from '../hooks/useFilters';
import { F, toPlateOptions, toRouteOptions } from '../components/filters/filterFields';
import PageContainer from '../components/layout/PageContainer';
import PageHeader from '../components/layout/PageHeader';
import { MODULE_GROUPS } from '../components/layout/moduleGroups';
import useTableState from '../hooks/useTableState';
import AppTablePagination from '../components/table/AppTablePagination';
import SortableTableHead from '../components/table/SortableTableHead';
import AppTableContainer from '../components/table/AppTableContainer';
import RowActions from '../components/table/RowActions';
import { formatDate } from '../utils/dateFormat';
import AppDialog from '../components/dialogs/AppDialog';
import { FactCheck as FactCheckIcon, Percent as PercentIcon, Groups as GroupsIcon, HowToReg as HowToRegIcon } from '@mui/icons-material';
import { StatCard, StatCardGrid } from '../components/StatCard';
import { loadCatalog } from '../services/catalogStore';
import useNotify from '../hooks/useNotify';
import { generateAttendanceReportPDF } from '../utils/attendanceReportPdf';
import { DIAS_SEMANA, MAX_MESES_REPORTE, TEXTO_LIMITE_REPORTE, validarRangoReporte, construirHorarios, nombreHorario } from '../utils/attendanceReportFormat';

// Columnas de la tabla de asistencias
const COLUMNS = [
    { id: 'fecha', label: 'Fecha' },
    { id: 'dia', label: 'Día' },
    { id: 'horario', label: 'Horario' },
    { id: 'monitora', label: 'Monitora' },
    { id: 'placa', label: 'Placa' },
    { id: 'ruta', label: 'Ruta' },
    { id: 'colegio', label: 'Colegio' },
    { id: 'total_alumnos', label: 'Total Alumnos', align: 'center' },
    { id: 'presentes', label: 'Presentes', align: 'center' },
    { id: 'asistencia', label: '% Asistencia', align: 'center' },
    { id: 'acciones', label: 'Acciones', align: 'center' },
];

const AttendanceManagementPage = () => {
    const [attendances, setAttendances] = useState([]);
    const [loading, setLoading] = useState(false);
    // Paginación (en el servidor)
    const table = useTableState();
    const { page, rowsPerPage } = table;
    const [totalCount, setTotalCount] = useState(0);
    const notify = useNotify();
    const [downloadingPdf, setDownloadingPdf] = useState(false);

    // Modal de detalles
    const [openModal, setOpenModal] = useState(false);
    const [selectedAttendance, setSelectedAttendance] = useState(null);
    const [loadingDetails, setLoadingDetails] = useState(false);
    const [attendanceDetails, setAttendanceDetails] = useState(null);

    // Filtros
    const [schools, setSchools] = useState([]);
    const [buses, setBuses] = useState([]);
    const [schoolRoutes, setSchoolRoutes] = useState([]);
    const [schoolScheduleCodes, setSchoolScheduleCodes] = useState([]);
    // Colegio que se está eligiendo (id, horarios y ciclo): el PDF lo reutiliza si coincide con el colegio aplicado.
    const [draftSchoolData, setDraftSchoolData] = useState(null);

    // Los horarios disponibles dependen del colegio que se está eligiendo (borrador), que se conoce después del hook
    const draftSchoolRef = useRef('');
    const draftSchoolForOptions = draftSchoolRef.current;

    const availableScheduleCodes = useMemo(() => {
        if (!draftSchoolForOptions) {
            return [...DEFAULT_SCHEDULE_CODES];
        }

        const codes = new Set();

        if (schoolScheduleCodes.length > 0) {
            schoolScheduleCodes.forEach(code => {
                if (code) {
                    codes.add(String(code).trim().toUpperCase());
                }
            });
        }

        attendances.forEach(attendance => {
            const code = String(attendance?.schedule || '').trim().toUpperCase();
            if (code) {
                codes.add(code);
            }
        });

        if (codes.size === 0) {
            DEFAULT_SCHEDULE_CODES.forEach(code => codes.add(code));
        }

        return Array.from(codes);
    }, [attendances, schoolScheduleCodes, draftSchoolForOptions]);

    const pageFilters = useFilters({
        fields: [
            F.cycle(),
            F.client({ label: 'Colegio', schools, corporations: [] }),
            F.plate({ options: toPlateOptions(buses) }),
            F.route({ options: toRouteOptions(schoolRoutes) }),
            F.schedule({ dependsOn: 'client', requireParent: false, options: availableScheduleCodes.map((code) => ({ value: code, label: getScheduleLabel(code) })) }),
            F.dateRange('dates'),
        ],
        onApplied: table.resetPage,
    });
    const {
        cycle: selectedCicloEscolar,
        client: selectedClient,
        plate: selectedPlate,
        route: selectedRoute,
        schedule: selectedSchedule,
        dates,
    } = pageFilters.applied;
    const selectedSchool = getClientSchoolId(selectedClient);
    const draftCycle = pageFilters.draft.cycle;
    const draftSchoolId = getClientSchoolId(pageFilters.draft.client);
    draftSchoolRef.current = draftSchoolId;

    // Estadísticas
    const [statistics, setStatistics] = useState({
        total: 0,
        averageAttendance: 0,
        totalStudents: 0,
        totalPresent: 0,
    });

    useEffect(() => {
        fetchSchools();
    }, [draftCycle]);

    useEffect(() => {
        if (draftSchoolId) {
            fetchBusesBySchool(draftSchoolId);
            fetchRouteNumbersBySchool(draftSchoolId);
            fetchSchoolSchedules(draftSchoolId);
        } else {
            setBuses([]);
            setSchoolRoutes([]);
            setSchoolScheduleCodes([]);
            setDraftSchoolData(null);
        }
    }, [draftSchoolId]);

    useEffect(() => {
        fetchAttendances();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [page, rowsPerPage, selectedSchool, selectedPlate, selectedRoute, selectedSchedule, selectedCicloEscolar, dates]);

    const fetchSchools = async () => {
        try {
            const schoolsList = await loadCatalog('schools', { ...getCicloEscolarFilterParams(draftCycle), includeArchived: true });
            const schoolsData = schoolsList;
            setSchools(schoolsData);
        } catch (error) {
            console.error('Error al cargar colegios:', error);
            setSchools([]);
        }
    };

    const fetchBusesBySchool = async (schoolId) => {
        try {
            const response = await api.get(`/buses/school/${schoolId}`);
            const busesData = Array.isArray(response.data) ? response.data : (response.data?.buses || []);
            setBuses(busesData);
        } catch (error) {
            console.error('Error al cargar buses:', error);
            setBuses([]);
        }
    };

    const fetchRouteNumbersBySchool = async (schoolId) => {
        try {
            const response = await api.get(`/routes/school/${schoolId}/numbers`);
            const numbers = Array.isArray(response.data?.routeNumbers) ? response.data.routeNumbers : (response.data?.routeNumbers || []);
            setSchoolRoutes(numbers);
        } catch (error) {
            console.error('Error al cargar números de ruta:', error);
            setSchoolRoutes([]);
        }
    };

    const fetchSchoolSchedules = async (schoolId) => {
        try {
            const response = await api.get(`/schools/${schoolId}`);
            const school = response.data?.school || response.data;
            setSchoolScheduleCodes(getScheduleCodesFromSchool(school?.schedules));
            setDraftSchoolData({
                id: String(schoolId),
                schedules: Array.isArray(school?.schedules) ? school.schedules : [],
                cicloEscolarId: school?.cicloEscolarId || null,
            });
        } catch (error) {
            console.error('Error al cargar horarios del colegio:', error);
            setSchoolScheduleCodes([]);
            setDraftSchoolData(null);
        }
    };

    // Filtros aplicados en el formato del backend; los usan la tabla y el reporte PDF.
    const buildFilterParams = () => {
        const filters = { ...getCicloEscolarFilterParams(selectedCicloEscolar) };
        if (selectedSchool) {
            filters.schoolId = selectedSchool;
        }
        if (selectedPlate) {
            filters.plate = selectedPlate;
        }
        if (selectedRoute) {
            filters.routeNumber = selectedRoute;
        }
        if (selectedSchedule) {
            filters.schedule = String(selectedSchedule).trim().toUpperCase();
        }
        if (dates.from) {
            filters.startDate = dates.from;
        }
        if (dates.to) {
            filters.endDate = dates.to;
        }
        return filters;
    };

    const fetchAttendances = async () => {
        setLoading(true);
        try {
            const filters = {
                page: page + 1,
                limit: rowsPerPage,
                ...buildFilterParams(),
            };

            const data = await getAttendances(filters);
            
            setAttendances(data.attendances || data.data || []);
            setTotalCount(data.total || 0);

            // Calcular estadísticas
            const attendanceList = data.attendances || data.data || [];
            if (attendanceList.length > 0) {
                const totalStudents = data.totalStudents !== undefined ? data.totalStudents : (data.attendances || []).reduce((sum, att) => sum + (att.totalAlumnos || 0), 0);
                const totalPresent = data.totalPresent !== undefined ? data.totalPresent : (data.attendances || []).reduce((sum, att) => sum + (att.alumnosPresentes || 0), 0);
                const avgAttendance = data.averageAttendance !== undefined ? data.averageAttendance : (totalStudents > 0 ? ((totalPresent / totalStudents) * 100).toFixed(2) : 0);

                setStatistics({
                    total: data.total || (data.attendances || []).length,
                    averageAttendance: Number(avgAttendance),
                    totalStudents,
                    totalPresent,
                });
            } else {
                setStatistics({
                    total: 0,
                    averageAttendance: 0,
                    totalStudents: 0,
                    totalPresent: 0,
                });
            }
        } catch (error) {
            console.error('Error al cargar asistencias:', error);
        } finally {
            setLoading(false);
        }
    };

    // Por qué no se puede descargar el PDF con los filtros aplicados (null si se puede): falta colegio o fechas, o el rango pasa de 3 meses.
    const motivoPdfBloqueado = selectedSchool ? validarRangoReporte(dates.from, dates.to) : 'SIN_COLEGIO';
    const tooltipPdf = {
        SIN_COLEGIO: 'Selecciona un colegio y aplica los filtros para descargar el reporte',
        FALTAN_FECHAS: `Elige un rango de fechas (desde y hasta) de hasta ${MAX_MESES_REPORTE} meses y aplica los filtros para descargar el reporte`,
        RANGO_EXCEDIDO: `El rango supera los ${MAX_MESES_REPORTE} meses que admite cada reporte`,
    }[motivoPdfBloqueado] || 'Reporte de asistencia de alumnos con los filtros aplicados';

    // Datos del colegio elegido para el PDF: su ciclo (el colegio es obligatorio y, con "Todos los ciclos", puede ser de
    // cualquier ciclo) y sus horarios (nombre y hora de salida). Si no se puede leer el ciclo se pone el id: nunca
    // "Todos los ciclos" por error. Sin horarios, el PDF usa los nombres y el orden habituales (AM, MD, PM, EX).
    const cargarDatosColegio = async () => {
        let cicloId = selectedCicloEscolar && selectedCicloEscolar !== ALL_CYCLES_VALUE ? selectedCicloEscolar : null;
        let horarios = [];
        try {
            // El colegio que se eligió en el filtro ya se leyó (horarios y ciclo): solo se vuelve a pedir si el borrador cambió.
            let school = draftSchoolData?.id === String(selectedSchool) ? draftSchoolData : null;
            if (!school) {
                const response = await api.get(`/schools/${selectedSchool}`);
                school = response.data?.school || response.data;
            }
            horarios = Array.isArray(school?.schedules) ? school.schedules : [];
            cicloId = school?.cicloEscolarId || cicloId;
            if (!cicloId) {
                return { ciclo: '', horarios };
            }
            const data = await getCiclosEscolares();
            const ciclos = data?.ciclosEscolares || data?.data || data || [];
            const ciclo = Array.isArray(ciclos) ? ciclos.find((c) => String(c.id) === String(cicloId)) : null;
            return { ciclo: ciclo ? getCicloEscolarOptionLabel(ciclo) : `Ciclo ${cicloId}`, horarios };
        } catch (error) {
            return { ciclo: cicloId ? `Ciclo ${cicloId}` : '', horarios };
        }
    };

    const handleDownloadPdf = async () => {
        if (motivoPdfBloqueado) {
            return;
        }
        setDownloadingPdf(true);
        try {
            const [report, { ciclo, horarios }] = await Promise.all([getAttendanceReport(buildFilterParams()), cargarDatosColegio()]);
            if (!report?.days?.length) {
                notify.warning('No hay asistencias para los filtros seleccionados');
                return;
            }
            // Los filtros aplicados al generar, para la hoja de resumen del PDF.
            await generateAttendanceReportPDF(report, {
                horarios,
                filtros: {
                    ciclo,
                    placa: selectedPlate,
                    ruta: selectedRoute,
                    horario: selectedSchedule ? nombreHorario({ schedule: selectedSchedule }, construirHorarios(horarios)) : '',
                    desde: dates.from,
                    hasta: dates.to,
                },
            });
        } catch (error) {
            notify.fromError(error, 'Error al generar el reporte de asistencia');
        } finally {
            setDownloadingPdf(false);
        }
    };

    // Register page-level refresh handler for global refresh control
    useRegisterPageRefresh(async () => {
        await fetchAttendances();
    }, [fetchAttendances]);

    const handleViewDetails = async (attendance) => {
        setSelectedAttendance(attendance);
        setOpenModal(true);
        setLoadingDetails(true);
        
        try {
            const details = await getAttendanceDetails(attendance.id);
            setAttendanceDetails(details);
        } catch (error) {
            console.error('Error al cargar detalles de asistencia:', error);
        } finally {
            setLoadingDetails(false);
        }
    };

    const handleCloseModal = () => {
        setOpenModal(false);
        setSelectedAttendance(null);
        setAttendanceDetails(null);
    };

    const getDayLabel = (day) => DIAS_SEMANA[day] || day;

    return (
            <PageContainer width="xl">
                <PageHeader
                    eyebrow={MODULE_GROUPS.monitoras}
                    title="Gestión de Asistencias"
                    subtitle="Visualiza y analiza los registros de asistencia de las monitoras"
                    actions={[
                        {
                            key: 'pdf',
                            label: 'Descargar PDF',
                            group: 'download',
                            onClick: handleDownloadPdf,
                            loading: downloadingPdf,
                            disabled: Boolean(motivoPdfBloqueado),
                            tooltip: tooltipPdf,
                        },
                    ]}
                />

                {/* Estadísticas */}
                <StatCardGrid columns={4}>
                    <StatCard label="Total registros" value={statistics.total} icon={<FactCheckIcon />} format="number" />
                    <StatCard label="Promedio asistencia" value={`${statistics.averageAttendance}%`} icon={<PercentIcon />} />
                    <StatCard label="Total alumnos" value={statistics.totalStudents} icon={<GroupsIcon />} format="number" />
                    <StatCard label="Alumnos presentes" value={statistics.totalPresent} icon={<HowToRegIcon />} format="number" />
                </StatCardGrid>

                {/* Filtros */}
                <FilterBar {...pageFilters.barProps} loading={loading} />

                {motivoPdfBloqueado === 'RANGO_EXCEDIDO' && (
                    <Alert severity="info" sx={{ mb: 2 }}>{TEXTO_LIMITE_REPORTE}</Alert>
                )}

                {/* Tabla */}
                <Paper>
                    {loading ? (
                        <Box display="flex" justifyContent="center" alignItems="center" p={5}>
                            <CircularProgress />
                        </Box>
                    ) : (
                        <>
                            <AppTableContainer>
                                <Table sx={{ minWidth: 980 }}>
                                    <SortableTableHead columns={COLUMNS} />
                                    <TableBody>
                                        {attendances.map((attendance) => {
                                            const percentage = attendance.totalAlumnos > 0
                                                ? ((attendance.alumnosPresentes / attendance.totalAlumnos) * 100).toFixed(1)
                                                : 0;
                                            
                                            return (
                                                <TableRow key={attendance.id}>
                                                    <TableCell>
                                                        {formatDate(attendance.fecha)}
                                                    </TableCell>
                                                    <TableCell>{getDayLabel(attendance.day)}</TableCell>
                                                    <TableCell>
                                                        <Chip 
                                                            label={getScheduleLabel(attendance.schedule)} 
                                                            size="small"
                                                            color={getScheduleColor(attendance.schedule)}
                                                        />
                                                    </TableCell>
                                                    <TableCell>
                                                        {attendance.monitora?.name || 'N/A'}
                                                    </TableCell>
                                                    <TableCell>
                                                        {attendance.bus?.plate || 'N/A'}
                                                    </TableCell>
                                                    <TableCell>
                                                        {attendance.routeNumber || 'N/A'}
                                                    </TableCell>
                                                    <TableCell>
                                                        {attendance.school?.name || 'N/A'}
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        {attendance.totalAlumnos}
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        {attendance.alumnosPresentes}
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        <Chip 
                                                            label={`${percentage}%`}
                                                            size="small"
                                                            color={
                                                                percentage >= 90 ? 'success' :
                                                                percentage >= 70 ? 'warning' : 'error'
                                                            }
                                                        />
                                                    </TableCell>
                                                    <TableCell align="center">
                                                        <RowActions
                                                            actions={[
                                                                { key: 'view', kind: 'view', color: 'primary', label: 'Ver lista de alumnos', icon: <VisibilityIcon fontSize="small" />, onClick: () => handleViewDetails(attendance) },
                                                            ]}
                                                        />
                                                    </TableCell>
                                                </TableRow>
                                            );
                                        })}
                                        {attendances.length === 0 && (
                                            <TableRow>
                                                <TableCell colSpan={10} align="center">
                                                    No se encontraron registros de asistencia
                                                </TableCell>
                                            </TableRow>
                                        )}
                                    </TableBody>
                                </Table>
                            </AppTableContainer>
                            <AppTablePagination count={totalCount} {...table.paginationProps} />
                        </>
                    )}
                </Paper>

                {/* Modal de Detalles de Asistencia */}
                <AppDialog
                    open={openModal}
                    onClose={handleCloseModal}
                    title="Lista de alumnos - asistencia"
                    subtitle={selectedAttendance
                        ? `${formatDate(selectedAttendance.fecha)} - ${getScheduleLabel(selectedAttendance.schedule)} - ${getDayLabel(selectedAttendance.day)}`
                        : undefined}
                    size="md"
                    readOnly
                >
                    {loadingDetails ? (
                        <Box display="flex" justifyContent="center" p={3}>
                            <CircularProgress />
                        </Box>
                    ) : attendanceDetails ? (
                        <Box>
                            {/* Resumen */}
                            <Box mb={3}>
                                <Grid container spacing={2}>
                                    <Grid item xs={12} sm={6}>
                                        <Card variant="outlined">
                                            <CardContent>
                                                <Typography variant="h6" color="success.main">
                                                    {attendanceDetails.students?.present?.length || 0}
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    Alumnos Presentes
                                                </Typography>
                                            </CardContent>
                                        </Card>
                                    </Grid>
                                    <Grid item xs={12} sm={6}>
                                        <Card variant="outlined">
                                            <CardContent>
                                                <Typography variant="h6" color="error.main">
                                                    {attendanceDetails.students?.absent?.length || 0}
                                                </Typography>
                                                <Typography variant="body2" color="textSecondary">
                                                    Alumnos Ausentes
                                                </Typography>
                                            </CardContent>
                                        </Card>
                                    </Grid>
                                </Grid>
                            </Box>

                            {/* Lista de Presentes */}
                            {attendanceDetails.students?.present && attendanceDetails.students.present.length > 0 && (
                                <Box mb={3}>
                                    <Typography variant="subtitle1" gutterBottom color="success.main" fontWeight="bold">
                                        ✓ Presentes ({attendanceDetails.students.present.length})
                                    </Typography>
                                    <List dense>
                                        {attendanceDetails.students.present.map((student) => (
                                            <ListItem key={student.id}>
                                                <ListItemIcon>
                                                    <CheckCircleIcon color="success" />
                                                </ListItemIcon>
                                                <ListItemText primary={student.fullName} />
                                            </ListItem>
                                        ))}
                                    </List>
                                    <Divider />
                                </Box>
                            )}

                            {/* Lista de Ausentes */}
                            {attendanceDetails.students?.absent && attendanceDetails.students.absent.length > 0 && (
                                <Box>
                                    <Typography variant="subtitle1" gutterBottom color="error.main" fontWeight="bold">
                                        ✗ Ausentes ({attendanceDetails.students.absent.length})
                                    </Typography>
                                    <List dense>
                                        {attendanceDetails.students.absent.map((student) => (
                                            <ListItem key={student.id}>
                                                <ListItemIcon>
                                                    <CancelIcon color="error" />
                                                </ListItemIcon>
                                                <ListItemText primary={student.fullName} />
                                            </ListItem>
                                        ))}
                                    </List>
                                </Box>
                            )}

                            {(!attendanceDetails.students?.present?.length && !attendanceDetails.students?.absent?.length) && (
                                <Typography align="center" color="textSecondary">
                                    No hay información de estudiantes para este registro
                                </Typography>
                            )}
                        </Box>
                    ) : (
                        <Typography align="center" color="textSecondary">
                            No se pudieron cargar los detalles
                        </Typography>
                    )}
                </AppDialog>
            </PageContainer>
    );
};

export default AttendanceManagementPage;
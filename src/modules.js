// modules.js
import {
    School,
    CalendarMonth,
    BarChart,
    People,
    Groups,
    DirectionsBus,
    History
} from '@mui/icons-material';

import RolesManagementPage from './pages/RolesManagementPage';
import MonitorsManagementPage from './pages/MonitorsManagementPage';
import PilotsManagementPage from './pages/PilotsManagementPage';
import SupervisorsManagementPage from './pages/SupervisorsManagementPage';
import AuxiliaresManagementPage from './pages/AuxiliaresManagementPage';
import GeneralStatisticsPage from './pages/GeneralStatisticsPage';
import FinancialStatisticsPage from './pages/FinancialStatisticsPage';
import CircularHistoryPage from './pages/CircularHistoryPage';
import NotificationHistoryPage from './pages/NotificationHistoryPage';
import ScheduledSendsPage from './pages/ScheduledSendsPage';
import BusesManagementPage from './pages/BusesManagementPage';
import RouteHistoryPage from './pages/RouteHistoryPage';
// ✅ REMOVIDO: import ActivityLogPage from './pages/ActivityLogPage';
import CicloEscolarSelectionPage from './pages/CicloEscolarSelectionPage';
import CiclosEscolaresPage from './pages/CiclosEscolaresPage';
import AttendanceManagementPage from './pages/AttendanceManagementPage';
import StudentIncidentsPage from './pages/StudentIncidentsPage';
import BusIncidentsPage from './pages/BusIncidentsPage';
import FailureMappingPage from './pages/FailureMappingPage';
import BusEmergenciesPage from './pages/BusEmergenciesPage';
import MechanicRequestsPage from './pages/MechanicRequestsPage';
import RouteTimeLogsPage from './pages/RouteTimeLogsPage';
import FuelRecordsPage from './pages/FuelRecordsPage';
import CorporationsPage from './pages/CorporationsPage';
import AssignmentHistoryPage from './pages/AssignmentHistoryPage';
import BusAssignmentHistoryPage from './pages/BusAssignmentHistoryPage';
import HistoricalDataPage from './pages/HistoricalDataPage';
import ScheduleSlotHistoryPage from './pages/ScheduleSlotHistoryPage';
import { MODULE_GROUPS } from './components/layout/moduleGroups';
import kitLocal from './kitLocal';

export const modules = [
    {
        key: 'gestion-personal',
        name: MODULE_GROUPS.personal,
        icon: People,
        submodules: [
            {
                key: 'usuarios',
                name: 'Usuarios',
                path: 'usuarios',
                component: RolesManagementPage,
            },
            {
                key: 'monitores',
                name: 'Monitores',
                path: 'monitores',
                component: MonitorsManagementPage,
            },
            {
                key: 'pilotos',
                name: 'Pilotos',
                path: 'pilotos',
                component: PilotsManagementPage,
            },
            {
                key: 'supervisores',
                name: 'Supervisores',
                path: 'supervisores',
                component: SupervisorsManagementPage,
            },
            {
                key: 'auxiliares',
                name: 'Auxiliares',
                path: 'auxiliares',
                component: AuxiliaresManagementPage,
            },
        ],
    },
    {
        key: 'gestion-colegios-rutas',
        name: MODULE_GROUPS.clientes,
        icon: School,
        submodules: [
            {
                key: 'colegios',
                name: 'Colegios',
                path: 'colegios',
                component: CicloEscolarSelectionPage,
            },
            {
                key: 'ciclos-escolares',
                name: 'Ciclos Escolares',
                path: 'ciclos-escolares',
                component: CiclosEscolaresPage,
                icon: CalendarMonth,
            },
            {
                key: 'corporaciones',
                name: 'Corporaciones',
                path: 'corporaciones',
                component: CorporationsPage,
            },
            {
                key: 'circulares-admin-listar',
                name: 'Historial de Circulares',
                path: 'circulares',
                component: CircularHistoryPage,
            },
            {
                key: 'notificaciones-admin-listar',
                name: 'Historial de Notificaciones',
                path: 'notificaciones',
                component: NotificationHistoryPage,
            },
            {
                key: 'envios-programados-listar',
                name: 'Envíos Programados',
                path: 'envios-programados',
                component: ScheduledSendsPage,
            },
            {
                key: 'historial-paradas',
                name: 'Historial de Paradas',
                path: 'historial-paradas',
                component: ScheduleSlotHistoryPage,
            },
        ],
    },
    {
        key: 'gestion-buses',
        name: MODULE_GROUPS.buses,
        icon: DirectionsBus,
        submodules: [
            {
                key: 'buses',
                name: 'Buses',
                path: 'buses',
                component: BusesManagementPage,
            },
            {
                key: 'historial-recorridos-rutas',
                name: 'Recorridos',
                path: 'historial-recorridos-rutas',
                component: RouteHistoryPage,
            },
            {
                key: 'historial-asignaciones-buses',
                name: 'Historial de Asignaciones de Buses',
                path: 'historial-asignaciones-buses',
                component: BusAssignmentHistoryPage,
            },
            {
                key: 'mapeo-fallas',
                name: 'Mapeo de Fallas',
                path: 'mapeo-fallas',
                component: FailureMappingPage,
            },
            {
                key: 'registros-combustible',
                name: 'Registros de Combustible',
                path: 'registros-combustible',
                component: FuelRecordsPage,
            },
            {
                key: 'incidentes-buses',
                name: 'Incidentes',
                path: 'incidentes-buses',
                component: BusIncidentsPage,
            },
            {
                key: 'emergencias-buses',
                name: 'Emergencias',
                path: 'emergencias-buses',
                component: BusEmergenciesPage,
            },
            {
                key: 'solicitudes-mecanica',
                name: 'Solicitudes de Mecánica',
                path: 'solicitudes-mecanica',
                component: MechanicRequestsPage,
            },
        ],
    },
    {
        key: 'gestion-monitoras',
        name: MODULE_GROUPS.monitoras,
        icon: Groups,
        submodules: [
            {
                key: 'asistencias',
                name: 'Asistencias',
                path: 'asistencias',
                component: AttendanceManagementPage,
            },
            {
                key: 'incidentes-conducta',
                name: 'Reportes de Conducta',
                path: 'incidentes-conducta',
                component: StudentIncidentsPage,
            },
            {
                key: 'horarios-rutas',
                name: 'Horarios de Rutas',
                path: 'horarios-rutas',
                component: RouteTimeLogsPage,
            },
        ],
    },
    {
        key: 'historiales',
        name: MODULE_GROUPS.historiales,
        icon: History,
        submodules: [
            {
                key: 'historial-ciclos',
                name: 'Historial de Ciclos Escolares',
                path: 'historial',
                component: HistoricalDataPage,
            },
            {
                key: 'historial-asignaciones',
                name: 'Historial de Asignaciones',
                path: 'historial-asignaciones',
                component: AssignmentHistoryPage,
            },
        ],
    },
    {
        key: 'reportes-estadisticas',
        name: MODULE_GROUPS.reportes,
        icon: BarChart,
        submodules: [
            {
                key: 'estadisticas-generales',
                name: 'Estadísticas Generales',
                path: 'estadisticas-generales',
                component: GeneralStatisticsPage,
            },
            {
                key: 'estadisticas-financieras',
                name: 'Estadísticas Financieras',
                path: 'estadisticas-financieras',
                component: FinancialStatisticsPage,
            },
        ],
    },
    // Módulos del kit de pruebas local (vacío fuera de local)
    ...kitLocal.modulos,
];

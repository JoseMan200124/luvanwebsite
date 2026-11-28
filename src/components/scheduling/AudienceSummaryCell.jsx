// src/components/scheduling/AudienceSummaryCell.jsx
// Celda "Audiencia" de los historiales de envíos (Notificaciones y Circulares): chips de los roles
// destinatarios y, debajo, cada colegio con el grupo al que se envió, o la cantidad de destinatarios
// concretos. Lee el `audience` que arma el backend (services/historyAudience.js).
import { Box, Chip, Tooltip, Typography } from '@mui/material';
import { globalScopeText, schoolScopeText } from './AudienceDetail';

const MAX_VISIBLE_SCHOOLS = 2;

const safeStr = (v) => (v == null ? '' : String(v)).trim();

// El rol "Padre" se muestra como "Familia" en los historiales.
export const getRoleLabel = (role) => {
    const normalizedRole = safeStr(role).toLowerCase();
    if (normalizedRole === 'padre' || normalizedRole === 'padres') {
        return 'Familia';
    }
    return safeStr(role) || 'Sin rol';
};

// Destinatarios concretos: notificaciones a usuarios ('users') y circulares a familias ('families').
const CONCRETE_KINDS = {
    users: { countKey: 'usersCount', singular: 'usuario específico', plural: 'usuarios específicos' },
    families: { countKey: 'familiesCount', singular: 'familia específica', plural: 'familias específicas' },
};

// Grupo del colegio: con muchas rutas se resume ("21 rutas") y la lista completa queda en el tooltip
// y en el detalle.
const SchoolScope = ({ school }) => {
    const full = schoolScopeText(school);
    const compact = schoolScopeText(school, { compactRoutes: true });
    const text = <Typography variant="caption" color="text.secondary" component="div">{compact}</Typography>;
    return compact === full ? text : <Tooltip title={full}>{text}</Tooltip>;
};

// Colegio y, debajo, a qué grupo se envió ("Colegio completo", "Ruta 19 · Horario AM", "Grado ...").
// Sin el desglose (respuestas viejas o envío recortado a todos los colegios) quedan solo los nombres.
const Schools = ({ schools, names, globalText }) => {
    if (schools.length === 0 && names.length === 0) {
        return (
            <Box>
                <Chip label="Todos los colegios" size="small" variant="outlined" color="primary" sx={{ fontWeight: 700 }} />
                {globalText && (
                    <Typography variant="caption" color="text.secondary" component="div">{globalText}</Typography>
                )}
            </Box>
        );
    }

    if (schools.length === 0) {
        const schoolsLabel = names.length > MAX_VISIBLE_SCHOOLS
            ? `${names.slice(0, MAX_VISIBLE_SCHOOLS).join(', ')} +${names.length - MAX_VISIBLE_SCHOOLS}`
            : names.join(', ');
        return (
            <Tooltip title={names.join(', ')}>
                <Typography variant="body2" component="span">{schoolsLabel}</Typography>
            </Tooltip>
        );
    }

    const hidden = schools.length - MAX_VISIBLE_SCHOOLS;
    return (
        <>
            {schools.slice(0, MAX_VISIBLE_SCHOOLS).map((school) => (
                <Box key={school.id}>
                    <Typography variant="body2">{school.label}</Typography>
                    <SchoolScope school={school} />
                </Box>
            ))}
            {hidden > 0 && (
                <Tooltip title={schools.map((school) => `${school.label}: ${schoolScopeText(school)}`).join(' · ')}>
                    <Typography variant="caption" color="primary" sx={{ fontWeight: 700, cursor: 'help' }}>
                        +{hidden} colegio{hidden === 1 ? '' : 's'} más (ver detalle)
                    </Typography>
                </Tooltip>
            )}
        </>
    );
};

const AudienceSummaryCell = ({ audience }) => {
    if (!audience) {
        return '—';
    }

    const roles = Array.isArray(audience.roleNames) ? audience.roleNames : [];
    const concrete = CONCRETE_KINDS[audience.kind];
    const count = concrete ? Number(audience[concrete.countKey]) || 0 : 0;

    return (
        <Box sx={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 0.5 }}>
            {roles.length > 0 && (
                <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
                    {roles.map((role) => (
                        <Chip key={role} label={getRoleLabel(role)} size="small" sx={{ fontWeight: 700 }} />
                    ))}
                </Box>
            )}
            {concrete ? (
                // Destinatarios concretos: el rol (arriba) dice qué tipo de usuarios son.
                <Chip
                    label={`${count} ${count === 1 ? concrete.singular : concrete.plural}`}
                    size="small"
                    variant="outlined"
                    color="secondary"
                    sx={{ fontWeight: 700 }}
                />
            ) : (
                <Schools
                    schools={Array.isArray(audience.schools) ? audience.schools : []}
                    names={Array.isArray(audience.schoolNames) ? audience.schoolNames : []}
                    globalText={globalScopeText(audience.global)}
                />
            )}
        </Box>
    );
};

export default AudienceSummaryCell;

import React, { useEffect, useRef, useState } from 'react';
import ReactDOM from 'react-dom';
import useScheduleSlots from '../../hooks/useScheduleSlots';
import useNotify from '../../hooks/useNotify';
import useConfirm from '../../hooks/useConfirm';
import PermissionGuard from '../PermissionGuard';

// Minimal modal + weekly editor for student's schedule slots
export default function StudentScheduleModal({ studentId, students, schoolId, cicloEscolarId, open, onClose }) {
  const notify = useNotify();
  const confirm = useConfirm();

  const confirmRemoveSlot = (slotId, day, targetStudentId) => confirm({
    title: 'Eliminar parada',
    message: 'Se eliminará esta parada. Esta acción no se puede deshacer.',
    confirmLabel: 'Eliminar',
    tone: 'danger',
    onConfirm: () => unaVez(() => removeSlotForDay(slotId, day, targetStudentId)),
  });

  const confirmRemoveAll = (targetStudentId) => {
    const st = (Array.isArray(students) ? students : []).find(x => x.id === targetStudentId);
    const name = st?.fullName ? st.fullName : `Alumno ${targetStudentId || ''}`;
    return confirm({
      title: 'Eliminar todas las paradas',
      message: `Se eliminarán todas las paradas de ${name}. Esta acción no se puede deshacer.`,
      confirmLabel: 'Eliminar todo',
      tone: 'danger',
      onConfirm: () => unaVez(() => removeAllSlotsForStudent(targetStudentId)),
    });
  };
  const getIsMobileViewport = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(max-width: 600px)').matches;
  const [isMobileViewport, setIsMobileViewport] = useState(getIsMobileViewport);
  // slotsMap: { [studentId]: [slots...] }
  const [slotsMap, setSlotsMap] = useState({});
  const [loading, setLoading] = useState(false);
  // Un doble clic enviaba dos peticiones y la segunda respondía "la parada cambió".
  const [enviando, setEnviando] = useState(false);
  const enviandoRef = useRef(false);
  const unaVez = async (accion) => {
    if (enviandoRef.current) {
        return;
    }
    enviandoRef.current = true;
    setEnviando(true);
    try {
      await accion();
    } finally {
      enviandoRef.current = false;
      setEnviando(false);
    }
  };
  // form (quick-add) removed — assignments handled via popup
  const [schoolSchedules, setSchoolSchedules] = useState([]);

  const { fetchSlots: loadSlots, fetchSchoolSchedules: loadSchoolSchedules, fetchRoutesByTime: loadRoutesByTime, createSlot: createRemoteSlot, deleteSlot: deleteRemoteSlot, updateSlot: updateRemoteSlot, fetchSchoolRouteNumbers: loadSchoolRouteNumbers } = useScheduleSlots();
  const [assignOpen, setAssignOpen] = useState(false);
  const [assignTargetStudentId, setAssignTargetStudentId] = useState(null); // current student for the assign popup
  // Confirm delete-all for a student

  // Assign Route form state (separate popup)
  const [assignForm, setAssignForm] = useState({ schoolSchedule: '', routeId: '', paradaTime: '', note: '', days: [] });
  const [assignRoutesOptions, setAssignRoutesOptions] = useState([]);
  const [assignEditing, setAssignEditing] = useState(null); // { slotId, day } when editing

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
        return undefined;
    }
    const mediaQuery = window.matchMedia('(max-width: 600px)');
    const handleChange = (event) => setIsMobileViewport(event.matches);
    setIsMobileViewport(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  useEffect(() => {
    if (!open) {
        return;
    }
    (async () => {
      setLoading(true);
      try {
        // load school schedules
        const sch = schoolId ? await loadSchoolSchedules(schoolId) : [];
        setSchoolSchedules(sch);
  // load canonical routeNumbers for this school
  const canonical = schoolId ? await loadSchoolRouteNumbers(schoolId) : [];
  // canonical is an array of route numbers (strings or numbers)
  setAssignRoutesOptions((canonical || []).map(rn => ({ routeNumber: rn, id: `school-${String(rn)}` })));
  console.log('[StudentScheduleModal] loaded schoolSchedules for schoolId=', schoolId, sch);
        // load slots for all students in the family
        const map = {};
        const list = Array.isArray(students) && students.length > 0 ? students : (studentId ? [{ id: studentId }] : []);
        await Promise.all(list.map(async (st) => {
          try {
            const s = await loadSlots(st.id);
            map[st.id] = s || [];
          } catch (e) {
            map[st.id] = [];
          }
        }));
        setSlotsMap(map);
  console.log('[StudentScheduleModal] loaded slotsMap:', map);
      } catch (err) {
        console.error(err);
      } finally {
        setLoading(false);
      }
    })();
  }, [open, studentId, students, schoolId, loadSlots, loadSchoolSchedules, loadSchoolRouteNumbers]);

  // Helper: parse a stored schoolSchedule string like "07:15 AM" or "07:15" into { time, code }
  function parseSchoolScheduleString(s) {
    if (!s) {
        return { time: null, code: null };
    }
    const str = String(s).trim();
    const timeMatch = str.match(/(\d{1,2}:\d{2})/);
    const time = timeMatch ? timeMatch[1] : null;
    // Extract code dynamically from configured school schedules.
    let code = null;
    if (time) {
      const after = str.slice(str.indexOf(time) + time.length).trim().toUpperCase();
      const candidateCodes = Array.from(new Set((schoolSchedules || [])
        .map((entry) => {
          if (!entry || typeof entry === 'string') {
              return null;
          }
          return entry.code ? String(entry.code).trim().toUpperCase() : null;
        })
        .filter(Boolean)))
        .sort((a, b) => b.length - a.length);
      const found = candidateCodes.find((c) => new RegExp(`\\b${c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(after));
      if (found) {
          code = found;
      }
    }
    return { time, code };
  }

  function getScheduleTime(entry) {
    if (!entry) {
        return '';
    }
    if (typeof entry === 'string') {
        return String(entry).trim();
    }
    const times = Array.isArray(entry.times) ? entry.times : (entry.times ? [entry.times] : []);
    return times[0] ? String(times[0]).trim() : '';
  }

  function getScheduleCode(entry) {
    if (!entry || typeof entry === 'string' || !entry.code) {
        return '';
    }
    return String(entry.code).trim().toUpperCase();
  }

  function buildScheduleSelectValue(entry) {
    const time = getScheduleTime(entry);
    const code = getScheduleCode(entry);
    if (!time) {
        return '';
    }
    return `${code || 'NO_CODE'}::${time}`;
  }

  function parseScheduleSelectValue(value) {
    if (!value) {
        return { code: null, time: '' };
    }
    const sep = String(value).indexOf('::');
    if (sep === -1) {
        return { code: null, time: String(value).trim() };
    }
    const rawCode = String(value).slice(0, sep).trim();
    const time = String(value).slice(sep + 2).trim();
    const code = rawCode && rawCode !== 'NO_CODE' ? rawCode.toUpperCase() : null;
    return { code, time };
  }

  function findScheduleBySelectValue(value, list) {
    if (!value || !Array.isArray(list)) {
        return null;
    }
    const parsed = parseScheduleSelectValue(value);
    if (parsed.code) {
      const exact = list.find((s) => {
        const code = getScheduleCode(s);
        const time = getScheduleTime(s);
        return code === parsed.code && time === parsed.time;
      });
      if (exact) {
          return exact;
      }
    }
    return list.find((s) => getScheduleTime(s) === parsed.time) || null;
  }

  // week day labels (UI labels are defined inline where needed)

  // Validate assignment before save: time format and conflicts with existing slots
  function validateAssign({ time, days }, editing) {
  if (!Array.isArray(days) || days.length === 0) {
      return { ok: false, message: 'Selecciona al menos un día.' };
  }

  // Conflict check removed: allow same time on the same day
  return { ok: true };
  }

  async function openAssignPopup(slot=null, day=null, studentArg=null) {
    console.log('[StudentScheduleModal] openAssignPopup called with slot=', slot, 'day=', day);
    setAssignEditing(null);
    setAssignRoutesOptions([]);
    // ensure school schedules loaded
    if (!schoolSchedules || schoolSchedules.length === 0) {
      const sch = schoolId ? await loadSchoolSchedules(schoolId) : [];
      setSchoolSchedules(sch);
    }

    // if caller passed a student (new signature supported below), handle it
    // Caller will call openAssignPopup(student, null, null) for new assignment
    // or openAssignPopup(student, slot, day) for edit
  let targetStudent = null;
    // allow caller to explicitly pass a student id/object as third arg
    if (studentArg) {
      targetStudent = typeof studentArg === 'object' ? studentArg : { id: studentArg };
    }
    if (!targetStudent && slot?.studentId) {
        targetStudent = { id: slot.studentId };
    }
    // if first arg is a student object
    if (slot?.id && slot.fullName && !day) {
      // called as openAssignPopup(student)
      targetStudent = slot;
      slot = null;
    }

    if (targetStudent == null && students?.length === 1) {
      // fallback to prop studentId / single student in students
      targetStudent = { id: studentId || (students[0]?.id) };
    }

    if (targetStudent) {
      setAssignTargetStudentId(targetStudent.id);
      console.log('[StudentScheduleModal] resolved targetStudent=', targetStudent.id);
    }

  if (slot && day) {
      // open as edit for a specific day
    const editing = { studentId: targetStudent ? targetStudent.id : (studentId || null), slotId: slot.id, day };
    setAssignEditing(editing);
    console.log('[StudentScheduleModal] opening edit for slotId=', slot.id, 'day=', day, 'studentId=', editing.studentId);
      // parse note JSON if present (backwards compatibility) but prefer column
      let parsed = {};
      try { parsed = typeof slot.note === 'string' ? JSON.parse(slot.note) : slot.note || {}; } catch(e) {}
      const ss = slot.schoolSchedule || parsed.schoolSchedule || '';
      const parsedSS = parseSchoolScheduleString(ss);
      const ssTime = parsedSS.time || '';
      const matchedFromStore = (Array.isArray(schoolSchedules) ? schoolSchedules : []).find((s) => {
        const code = getScheduleCode(s);
        const time = getScheduleTime(s);
        if (!time || time !== ssTime) {
            return false;
        }
        if (parsedSS.code) {
            return code === parsedSS.code;
        }
        return true;
      });
      setAssignForm({
        schoolSchedule: matchedFromStore ? buildScheduleSelectValue(matchedFromStore) : (ssTime ? `NO_CODE::${ssTime}` : ''),
        // prefer routeNumber stored on slot
        routeId: slot.routeNumber ? String(slot.routeNumber) : '',
        paradaTime: slot.time || '',
        note: parsed.note || (slot.note && typeof slot.note === 'string' ? slot.note : ''),
        days: [day]
      });
      // load routes for the time-only value and intersect with canonical routeNumbers
      if (ssTime) {
        try {
          const timeRoutes = await loadRoutesByTime(schoolId, null, parsedSS.code || null);
          // If we already have canonical routeNumbers loaded, prefer those and intersect
          const canonicalRNs = Array.isArray(assignRoutesOptions) && assignRoutesOptions.length > 0 ? assignRoutesOptions.map(x => String(x.routeNumber)) : [];
          if (canonicalRNs.length > 0) {
            const intersect = (timeRoutes || []).filter(r => canonicalRNs.includes(String(r.routeNumber)));
            // If intersection empty, fallback to timeRoutes
            setAssignRoutesOptions(intersect.length > 0 ? intersect : (timeRoutes || []));
            console.log('[StudentScheduleModal] intersected canonical and timeRoutes:', intersect);
          } else {
            setAssignRoutesOptions(timeRoutes || []);
            console.log('[StudentScheduleModal] loaded routes for schoolSchedule(time)=', ssTime, timeRoutes);
          }
        } catch (err) {
          console.error(err);
          setAssignRoutesOptions([]);
        }
      }
      setAssignOpen(true);
      return;
    }

    // new assignment
  setAssignForm({ schoolSchedule: '', routeId: '', paradaTime: '', note: '', days: [] });
    setAssignOpen(true);
  }

  async function handleAssignScheduleSelect(selectedValue) {
    const { time: timeVal, code: codeVal } = parseScheduleSelectValue(selectedValue);
    // fetch routes for selected schedule
    setAssignForm(f => {
      // Find the schedule entry by code+time to avoid collisions (e.g. MD 12:00 vs LUNES 12:00)
      const matchedSch = findScheduleBySelectValue(selectedValue, schoolSchedules || []);
      const schDays = (matchedSch && Array.isArray(matchedSch.days) && matchedSch.days.length > 0)
        ? matchedSch.days
        : null; // null means all days allowed
      // Clear any currently selected days that are not allowed by the new schedule
      const filteredDays = schDays
        ? (f.days || []).filter(d => schDays.includes(d))
        : f.days;
      return { ...f, schoolSchedule: selectedValue, days: filteredDays };
    });
    console.log('[StudentScheduleModal] schedule selected=', selectedValue, 'time=', timeVal);
    if (!timeVal) {
        return setAssignRoutesOptions([]);
    }
    try {
      const r = await loadRoutesByTime(schoolId, null, codeVal || null);
      setAssignRoutesOptions(r || []);
      console.log('[StudentScheduleModal] routes loaded for code=', codeVal, r);
    } catch (err) {
      console.error(err);
      setAssignRoutesOptions([]);
    }
  }

  const SLOT_CAMBIADO = 'Esta parada cambió mientras la tenías abierta. Se recargaron los datos.';

  async function recargarAlumno(targetStudent) {
    const slots = await loadSlots(targetStudent);
    setSlotsMap(prev => ({ ...prev, [targetStudent]: slots }));
  }

  async function manejarErrorSlot(err, targetStudent, mensaje) {
    console.error(err);
    if (err?.response?.data?.code === 'SLOT_MODIFICADO') {
      notify.warning(SLOT_CAMBIADO);
      setAssignOpen(false);
      setAssignEditing(null);
      await recargarAlumno(targetStudent).catch(() => {});
      return;
    }
    notify.fromError(err, mensaje);
  }

  async function saveAssignedRoute() {
  const resolvedStudent = (assignEditing?.studentId) || assignTargetStudentId || studentId || (students?.[0]?.id);
  console.log('[StudentScheduleModal] saveAssignedRoute called. resolvedStudent=', resolvedStudent, 'assignEditing=', assignEditing, 'assignForm=', assignForm);
    if (!resolvedStudent) {
        return notify.warning('Selecciona o proporciona un alumno antes de guardar');
    }
    // validate
  const { schoolSchedule, routeId, paradaTime, note: noteText, days } = assignForm;
    if (!schoolSchedule || !paradaTime || !days || days.length === 0) {
        return notify.warning('Completa todos los campos');
    }
  // validate time format and conflicts
  const validation = validateAssign({ time: paradaTime, days }, assignEditing);
  if (!validation.ok) {
      return notify.warning(validation.message);
  }
    // Build schoolSchedule string including selected dynamic code when possible
    const selectedSchedule = parseScheduleSelectValue(schoolSchedule);
    const matchedSchedule = findScheduleBySelectValue(schoolSchedule, schoolSchedules || []);
    const matchedCode = matchedSchedule?.code ? String(matchedSchedule.code).toUpperCase() : null;
    const schoolScheduleOut = selectedSchedule.time
      ? (matchedCode ? `${selectedSchedule.time} ${matchedCode}` : selectedSchedule.time)
      : null;

    // build payload: routeId represents the routeNumber. Send only routeNumber.
    const payload = {
      time: paradaTime,
      note: noteText || '',
      schoolSchedule: schoolScheduleOut,
      days,
      routeNumber: routeId ? String(routeId) : null
    };
    console.log('[StudentScheduleModal] payload prepared=', payload);
    const targetStudent = resolvedStudent;
    try {
      if (!assignEditing) {
        await createRemoteSlot(targetStudent, payload);
      } else {
        const { slotId, day } = assignEditing;
        const original = (slotsMap[targetStudent] || []).find(s => s.id === slotId);
        if (!original) {
          notify.warning(SLOT_CAMBIADO);
          setAssignOpen(false);
          setAssignEditing(null);
          await recargarAlumno(targetStudent);
          return;
        }
        // El backend decide si actualiza la fila o la divide, en una sola transacción.
        await updateRemoteSlot(targetStudent, slotId, { ...payload, diaEditado: day }, original);
      }
      await recargarAlumno(targetStudent);
      setAssignOpen(false);
      setAssignEditing(null);
    } catch (err) {
      await manejarErrorSlot(err, targetStudent, 'Error al guardar la parada');
    }
  }

  // Quita solo ese día; si era el último, elimina la parada.
  async function removeSlotForDay(slotId, day, targetStudentIdParam) {
    const targetStudent = targetStudentIdParam ?? (assignTargetStudentId || studentId || (students?.[0]?.id));
    const slot = (slotsMap[targetStudent] || []).find(s => s.id === slotId);
    if (!targetStudent || !slot) {
        return;
    }
    const currentDays = Array.isArray(slot.days) ? slot.days : [];
    try {
      if (currentDays.length <= 1) {
        await deleteRemoteSlot(targetStudent, slotId, slot);
      } else {
        await updateRemoteSlot(targetStudent, slotId, { days: currentDays.filter(d => d !== day) }, slot);
      }
      await recargarAlumno(targetStudent);
    } catch (err) {
      await manejarErrorSlot(err, targetStudent, 'Error al eliminar la parada');
    }
  }

  async function removeAllSlotsForStudent(targetStudentId) {
    if (!targetStudentId) {
        return;
    }
    try {
      // De una en una para no saturar el servidor
      for (const s of (slotsMap[targetStudentId] || [])) {
        await deleteRemoteSlot(targetStudentId, s.id, s);
      }
      await recargarAlumno(targetStudentId);
    } catch (err) {
      await manejarErrorSlot(err, targetStudentId, 'Error al eliminar las paradas');
      // Con SLOT_MODIFICADO ya recargó; en otro fallo puede haber paradas eliminadas antes del error.
      if (err?.response?.data?.code !== 'SLOT_MODIFICADO') {
        await recargarAlumno(targetStudentId).catch(() => {});
      }
    }
  }

  if (!open) {
      return null;
  }

  // week constant no longer used; grid renders only mon-fri
  const DAYS = ['monday','tuesday','wednesday','thursday','friday'];

  const modalContent = (
    <div style={{ position: 'fixed', inset: 0, backgroundColor: 'rgba(0,0,0,0.45)', display: 'flex', alignItems: isMobileViewport ? 'flex-start' : 'center', justifyContent: 'center', zIndex: 30000, padding: isMobileViewport ? 12 : 0, overflow: isMobileViewport ? 'auto' : 'hidden' }}>
      <div style={{ background: 'white', padding: isMobileViewport ? 'clamp(12px, 3vw, 24px)' : 24, borderRadius: 8, width: isMobileViewport ? 'min(95vw, 1400px)' : '95vw', maxWidth: 1400, maxHeight: isMobileViewport ? 'calc(100dvh - 24px)' : '85vh', overflow: 'auto', zIndex: 30001 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: isMobileViewport ? 12 : 0, flexWrap: isMobileViewport ? 'wrap' : 'nowrap', marginBottom: 12 }}>
          <h3 style={{ fontSize: 18, fontWeight: 600 }}>Horario por estudiante</h3>
          <button type="button" style={{ fontSize: 13, color: '#4B5563' }} onClick={onClose}>Cerrar</button>
        </div>

  {/* Top quick-add form removed — assignment handled in the "Asignar Ruta" popup */}

        <div>
              {loading ? <div>Cargando...</div> : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              {(Array.isArray(students) && students.length > 0 ? students : (studentId ? [{ id: studentId, fullName: 'Alumno' }] : [])).map(st => (
                <div key={st.id} style={{ border: '1px solid #eef2f7', borderRadius: 8, padding: 12, background: '#FBFDFF' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: isMobileViewport ? 12 : 0, flexWrap: isMobileViewport ? 'wrap' : 'nowrap', marginBottom: 8 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: isMobileViewport ? 'wrap' : 'nowrap', minWidth: 0 }}>
                      <div style={{ fontSize: 15, fontWeight: 700 }}>{st.fullName || `Alumno ${st.id}`}</div>
                      <div style={{ fontSize: 15, color: '#6B7280' }}>{st.grade || '—'}</div>
                    </div>
                    <div>
                      <div style={{ display: 'flex', gap: 8, flexWrap: isMobileViewport ? 'wrap' : 'nowrap' }}>
                        <PermissionGuard permission="historial-paradas-listar">
                          <a
                            href={`/admin/historial-paradas?${cicloEscolarId ? `cycle=${cicloEscolarId}&` : ''}student=${st.id}~${encodeURIComponent(st.fullName || '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ background: '#fff', color: '#374151', padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', textDecoration: 'none' }}
                          >
                            Ver historial
                          </a>
                        </PermissionGuard>
                        <button type="button" onClick={()=>openAssignPopup(st)} style={{ background: '#0ea5a4', color: '#fff', padding: '6px 10px', borderRadius: 6 }}>Asignar Ruta</button>
                        <button
                          type="button"
                          onClick={() => confirmRemoveAll(st.id)}
                          style={{ background: '#ffffff', color: '#DC2626', padding: '6px 10px', borderRadius: 6, border: '1px solid #fecaca' }}
                          disabled={enviando || !slotsMap[st.id] || slotsMap[st.id].length === 0}
                          title={(!slotsMap[st.id] || slotsMap[st.id].length === 0) ? 'Sin paradas para eliminar' : 'Eliminar todas las paradas'}
                        >
                          Eliminar todo
                        </button>
                      </div>
                    </div>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: isMobileViewport ? 'repeat(auto-fit, minmax(min(100%, 220px), 1fr))' : 'repeat(5, 1fr)', gap: 12 }}>
                    {['monday','tuesday','wednesday','thursday','friday'].map(d => {
                      const labelMap = { monday: 'Lunes', tuesday: 'Martes', wednesday: 'Miércoles', thursday: 'Jueves', friday: 'Viernes' };
                      const daySlots = (slotsMap[st.id] || []).filter(s => Array.isArray(s.days) && s.days.includes(d));

                      const getSlotType = (s) => {
                        try {
                          const parsed = typeof s.note === 'string' ? JSON.parse(s.note) : s.note;
                          const sch = parsed?.schoolSchedule;
                          if (sch) {
                              return s.time <= sch ? 'entrada' : 'salida';
                          }
                        } catch (e) {}
                        // fallback by time of day
                        if (s.time && s.time < '12:00') {
                            return 'entrada';
                        }
                        return 'salida';
                      }

                      const entradaSlots = daySlots.filter(s=>getSlotType(s) === 'entrada');
                      const salidaSlots = daySlots.filter(s=>getSlotType(s) === 'salida');

                      const renderCard = (s, day) => (
                        <div key={s.id} style={{ marginBottom: 8, padding: 10, borderRadius: 8, background: '#ffffff', boxShadow: '0 4px 10px rgba(2,6,23,0.04)', border: '1px solid #e6eef6' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                            <div style={{ fontSize: 15, fontWeight: 700 }}>{s.time}</div>
                            <div style={{ display: 'flex', gap: 8 }}>
                                    <button type="button" onClick={() => confirmRemoveSlot(s.id, day, st.id)} disabled={enviando} style={{ background: 'transparent', border: 'none', color: '#DC2626', cursor: 'pointer' }} title="Eliminar">🗑</button>
                              <button type="button" onClick={()=>{ openAssignPopup(s, day, st.id); }} style={{ background: 'transparent', border: 'none', color: '#2563EB', cursor: 'pointer' }} title="Editar">✏️</button>
                            </div>
                          </div>
                          <div style={{ fontSize: 13, color: '#4B5563', marginBottom: 6 }}>Hora colegio: {(() => { try { const parsed = typeof s.note === 'string' ? JSON.parse(s.note) : s.note; return s.schoolSchedule || (parsed?.schoolSchedule) || '—'; } catch(e) { return s.schoolSchedule || '—'; } })()}</div>
                          <div style={{ fontSize: 13, color: '#4B5563', marginBottom: 6 }}>{s.routeNumber ? `Ruta ${s.routeNumber}` : 'Ruta: —'}</div>
                          <div style={{ fontSize: 12, color: '#6B7280' }}>Hora parada: {s.time}</div>
                          <div style={{ fontSize: 12, color: '#6B7280' }}>Nota parada: {(() => { try { const parsed = typeof s.note === 'string' ? JSON.parse(s.note) : s.note; return parsed?.note ? parsed.note : (s.note && typeof s.note === 'string' ? s.note : ''); } catch(e) { return s.note || ''; } })()}</div>
                        </div>
                      );

                      return (
                        <div key={d} style={{ border: '1px solid #eef2f7', borderRadius: 8, padding: 12, background: '#FBFDFF' }}>
                          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 8, textAlign: 'center', color: '#374151' }}>{labelMap[d]}</div>
                          <div style={{ display: 'grid', gridTemplateColumns: isMobileViewport ? 'repeat(auto-fit, minmax(120px, 1fr))' : '1fr 1fr', gap: 8 }}>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Entrada</div>
                              {entradaSlots.length === 0 ? <div style={{ padding: 10, borderRadius: 6, background: '#f3f7fa', color: '#6B7280', textAlign: 'center' }}>Sin asignación</div> : entradaSlots.map(s => renderCard(s, d))}
                            </div>
                            <div>
                              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Salida</div>
                              {salidaSlots.length === 0 ? <div style={{ padding: 10, borderRadius: 6, background: '#f3f7fa', color: '#6B7280', textAlign: 'center' }}>Sin asignación</div> : salidaSlots.map(s => renderCard(s, d))}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

          {/* Assign Route popup */}
          {assignOpen && (
            <div style={{ position: 'fixed', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 31000 }}>
              <div style={{ background: '#fff', padding: isMobileViewport ? 'clamp(12px, 3vw, 20px)' : 20, borderRadius: 8, width: 'min(720px, 95vw)', maxHeight: isMobileViewport ? 'calc(100dvh - 24px)' : 'none', overflow: isMobileViewport ? 'auto' : 'visible', boxShadow: '0 6px 24px rgba(0,0,0,0.2)' }}>
                <h3 style={{ marginTop: 0 }}>Asignar Ruta</h3>
                <div style={{ display: 'grid', gridTemplateColumns: isMobileViewport ? 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))' : '1fr 1fr', gap: 8 }}>
                  <div>
                    <label style={{ fontSize: 13 }}>Seleccionar Hora Colegio</label>
                    <select style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }} value={assignForm.schoolSchedule} onChange={e=>handleAssignScheduleSelect(e.target.value)}>
                      <option value=''>-- seleccionar --</option>
                      {schoolSchedules.map((s, i) => {
                        const isStr = typeof s === 'string';
                        const times = isStr ? [s] : (Array.isArray(s.times) ? s.times : (s?.times ? [s.times] : []));
                        const val = buildScheduleSelectValue(s);
                        const label = isStr ? s : `${s.name || 'Horario'} — ${times.join(', ')}`;
                        return <option key={i} value={val}>{label}</option>;
                      })}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 13 }}>Número de Ruta</label>
                    <select style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }} value={assignForm.routeId} onChange={e=>setAssignForm(f=>({...f, routeId: e.target.value}))}>
                      <option value=''>-- seleccionar --</option>
                      {assignRoutesOptions.map(r => {
                        // Prefer an explicit routeNumber. If missing, mark option as disabled
                        const hasRouteNumber = r?.routeNumber !== undefined && r.routeNumber !== null && String(r.routeNumber).trim() !== '';
                        const value = hasRouteNumber ? String(r.routeNumber) : '';
                        const label = hasRouteNumber ? `Ruta ${r.routeNumber}` : `Ruta (sin número) — ID ${r.id || '—'}`;
                        // Use r.id or a fallback for key stability
                        const key = r && (r.id || (r.routeNumber || String(Math.random())));
                        return (
                          <option key={key} value={value} disabled={!hasRouteNumber}>{label}</option>
                        );
                      })}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 13 }}>Hora Parada (HH:mm)</label>
                    <input type='time' style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }} value={assignForm.paradaTime} onChange={e=>setAssignForm(f=>({...f, paradaTime: e.target.value}))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 13 }}>Nota Parada</label>
                    <input type='text' style={{ width: '100%', padding: 8, borderRadius: 6, border: '1px solid #d1d5db' }} value={assignForm.note} onChange={e=>setAssignForm(f=>({...f, note: e.target.value}))} />
                  </div>
                  <div style={{ gridColumn: isMobileViewport ? '1 / -1' : '1 / span 2' }}>
                    <label style={{ fontSize: 13 }}>Días</label>
                    {(() => {
                      // Compute allowed days based on the selected schedule's days restriction
                      const matchedSch = assignForm.schoolSchedule
                        ? findScheduleBySelectValue(assignForm.schoolSchedule, schoolSchedules || [])
                        : null;
                      const schDays = (matchedSch && Array.isArray(matchedSch.days) && matchedSch.days.length > 0)
                        ? matchedSch.days
                        : null; // null = all days allowed
                      const allowedDays = schDays
                        ? DAYS.filter(d => schDays.includes(d))
                        : DAYS;
                      const dayLabelMap = { monday: 'Lun', tuesday: 'Mar', wednesday: 'Mié', thursday: 'Jue', friday: 'Vie' };
                      return (
                        <>
                          {schDays && allowedDays.length < 5 && (
                            <div style={{ fontSize: 12, color: '#6B7280', marginTop: 4, marginBottom: 2 }}>
                              Este horario solo aplica: {allowedDays.map(d => dayLabelMap[d] || d).join(', ')}
                            </div>
                          )}
                          <div style={{ display: 'flex', gap: 8, marginTop: 8, flexWrap: isMobileViewport ? 'wrap' : 'nowrap' }}>
                            {/* Select all / deselect all button */}
                            <button
                              type='button'
                              onClick={() => {
                                const allSelected = allowedDays.every(d => Array.isArray(assignForm.days) && assignForm.days.includes(d));
                                setAssignForm(f => ({ ...f, days: allSelected ? [] : [...allowedDays] }));
                              }}
                              style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: (Array.isArray(assignForm.days) && assignForm.days.length === allowedDays.length && allowedDays.length > 0) ? '#2563EB' : '#fff', color: (Array.isArray(assignForm.days) && assignForm.days.length === allowedDays.length && allowedDays.length > 0) ? '#fff' : '#374151' }}
                            >
                              Todos
                            </button>
                            {allowedDays.map(day => (
                              <button key={day} type='button' onClick={()=>{
                                setAssignForm(f=>({ ...f, days: f.days.includes(day) ? f.days.filter(d=>d!==day) : [...f.days, day] }));
                              }} style={{ padding: '6px 10px', borderRadius: 6, border: '1px solid #d1d5db', background: assignForm.days.includes(day)?'#2563EB':'#fff', color: assignForm.days.includes(day)?'#fff':'#374151' }}>{dayLabelMap[day] || day.substring(0,3)}</button>
                            ))}
                          </div>
                        </>
                      );
                    })()}
                  </div>
                </div>
                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
                  <button type='button' onClick={()=>setAssignOpen(false)} style={{ padding: '8px 12px', borderRadius: 6 }}>Cancelar</button>
                  <button type='button' onClick={() => unaVez(saveAssignedRoute)} disabled={enviando} style={{ padding: '8px 12px', borderRadius: 6, background: '#059669', color: '#fff', opacity: enviando ? 0.6 : 1 }}>{enviando ? 'Guardando…' : 'Guardar'}</button>
                </div>
              </div>
            </div>
          )}

      </div>
    </div>
  );

  return ReactDOM.createPortal(modalContent, document.body);
}

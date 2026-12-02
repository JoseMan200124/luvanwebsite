// src/utils/attendanceReportPdf.js
// Reporte PDF de asistencia de alumnos: una hoja de resumen (tarjetas, filtros utilizados y resumen por ruta) y,
// después, un bloque por día con un encabezado por ruta y, debajo, una tabla por viaje (horario).
// Sigue el formato de los reportes de Ingresos y Combustible (tarjetas KPI, cabeceras gris oscuro, fila de total
// celeste, números a la derecha, cabecera de continuación) y lleva el logo y los colores de marca de Luvan.
import jsPDF from 'jspdf';
import 'jspdf-autotable';
import moment from 'moment-timezone';
import { formatDate, formatDateTime, formatClock, EMPTY_VALUE } from './dateFormat';
import {
    DIAS_SEMANA, ordenarAlumnosPorParada, ordenarViajes, resumirDia, construirHorarios, nombreHorario, horarioDeViaje, nombreArchivoReporte, resumirReporte, describirFiltros, formatearNumero, colorAsistencia,
} from './attendanceReportFormat';

const MARGEN = 14;
const INICIO_RESUMEN = 33; // contenido de la página 1, debajo del encabezado con logo
const INICIO_DETALLE = 20; // contenido de las demás páginas, debajo del encabezado de continuación
const MARGEN_INFERIOR = 14;
const TITULO = 'Reporte de asistencia de alumnos';
const NOTA_PIE = 'Grado, parada y hora de parada son los vigentes al registrar cada asistencia; los registros anteriores al guardado completo lo indican.';
const NOTA_ORDEN = 'Los días van en orden cronológico y cada día y cada ruta empiezan en una página nueva. Cada día abre con un resumen por ruta y horario; luego, cada ruta (en orden alfanumérico: 2 antes que 10) lleva sus horarios, de la hora de salida más temprana a la más tardía, con el nombre y la hora que tienen en el colegio. Los alumnos van por hora de parada.';
const NOTA_RESUMEN = 'Alumnos distintos: cada alumno cuenta una sola vez en el período (por nombre). Marcas de asistencia: cada alumno marcado presente o ausente en cada viaje, así que quien viaja varios días suma varias marcas; presentes, ausentes y el % de asistencia se calculan sobre marcas. En el total, los alumnos distintos no son la suma de las rutas: un alumno puede aparecer en más de una.';

const TEXTO = [17, 24, 39];
const GRIS = [107, 114, 128];
const BORDE = 225;
const CABECERA = [55, 65, 81];
const FILA_ALTERNA = [247, 247, 248];
const FILA_TOTAL = [227, 242, 253];
const FONDO_DIA = [243, 244, 246];
const VERDE_MARCA = [52, 164, 88]; // #34A458
const AZUL_MARCA = [14, 48, 242]; // #0E30F2
const AZUL = [25, 118, 210];
const AUSENTE = [198, 40, 40];
const AUSENTE_FONDO = [254, 242, 242];
const PRESENTE = [46, 125, 50];
const NIVEL = { alta: [46, 125, 50], media: [237, 108, 2], baja: [198, 40, 40] };

// autoTable pinta cada celda como un rectángulo propio; al ampliar el PDF, el visor suaviza los bordes de rectángulos
// vecinos y deja líneas verticales claras entre columnas. Se pinta el fondo de la fila de una sola vez (con el color que
// ya calculó autoTable en la primera celda) y las celdas quedan sin fondo.
const pintarFondoDeFilaContinuo = (doc) => (datos) => {
    const color = datos.cell.styles.fillColor;
    if (datos.column.index === 0 && color !== false && color !== undefined && color !== null) {
        const ancho = datos.table.columns.reduce((suma, columna) => suma + columna.width, 0);
        doc.setFillColor(...(Array.isArray(color) ? color : [color]));
        // 0.1 mm de más hacia abajo: la fila siguiente lo cubre, así tampoco queda costura horizontal.
        doc.rect(datos.table.settings.margin.left, datos.cell.y, ancho, datos.row.height + 0.1, 'F');
    }
    datos.cell.styles.fillColor = false;
};

const porcentajeCelda = (celda) => (celda.total > 0 ? (celda.presentes / celda.total) * 100 : 0);
const textoOVacio = (valor) => (valor === null || valor === undefined || valor === '' ? EMPTY_VALUE : String(valor));

// Logo de public/ reducido a 360 px de ancho (el original pesa ~240 KB). Sin logo el reporte sale igual.
const cargarLogo = async () => {
    try {
        const respuesta = await fetch(`${process.env.PUBLIC_URL || ''}/logo.png`);
        if (!respuesta.ok) {
            return null;
        }
        const blob = await respuesta.blob();
        const original = await new Promise((resolve) => {
            const lector = new FileReader();
            lector.onloadend = () => resolve(lector.result);
            lector.onerror = () => resolve(null);
            lector.readAsDataURL(blob);
        });
        if (!original) {
            return null;
        }
        return await new Promise((resolve) => {
            const imagen = new Image();
            imagen.onload = () => {
                const ancho = 360;
                const alto = Math.round((imagen.height * ancho) / imagen.width);
                const lienzo = document.createElement('canvas');
                lienzo.width = ancho;
                lienzo.height = alto;
                lienzo.getContext('2d').drawImage(imagen, 0, 0, ancho, alto);
                resolve({ data: lienzo.toDataURL('image/png'), proporcion: ancho / alto });
            };
            imagen.onerror = () => resolve(null);
            imagen.src = original;
        });
    } catch (error) {
        // El logo es opcional: sin red o sin archivo, el reporte se genera igual sin él.
        return null;
    }
};

/**
 * @param {Object} report - respuesta de GET /monitora/asistencia/reporte
 * @param {Object} [opciones]
 * @param {Object} [opciones.filtros] - filtros con los que se pidió el reporte, para la hoja de resumen:
 *   { ciclo, colegio, placa, ruta, horario, desde, hasta } (texto ya legible; lo vacío se muestra como "Todos/Todas")
 */
export async function generateAttendanceReportPDF(report, { filtros = {}, horarios: horariosColegio = [] } = {}) {
    const horarios = construirHorarios(horariosColegio);
    const logo = await cargarLogo();
    const doc = new jsPDF({ orientation: 'portrait', format: 'letter', compress: true });
    const anchoPagina = doc.internal.pageSize.getWidth();
    const altoPagina = doc.internal.pageSize.getHeight();
    const anchoUtil = anchoPagina - (MARGEN * 2);
    const colegio = report?.school?.name || '';
    const rango = `${formatDate(report?.startDate)} – ${formatDate(report?.endDate)}`;
    const generado = `Generado el ${formatDateTime(new Date())} (hora Guatemala)`;

    const color = (rgb) => doc.setTextColor(rgb[0], rgb[1], rgb[2]);
    // Acepta un texto o un arreglo de líneas (resultado de splitTextToSize).
    const texto = (valor, x, y, opciones) => doc.text(Array.isArray(valor) ? valor : String(valor), x, y, opciones);
    const fuente = (estilo, tamano, rgb = TEXTO) => {
        doc.setFont(undefined, estilo);
        doc.setFontSize(tamano);
        color(rgb);
    };

    // Texto que cabe en `ancho` mm: si no, se corta con puntos suspensivos.
    const ajustar = (valor, ancho) => {
        let salida = String(valor);
        if (doc.getTextWidth(salida) <= ancho) {
            return salida;
        }
        while (salida.length > 1 && doc.getTextWidth(`${salida}…`) > ancho) {
            salida = salida.slice(0, -1);
        }
        return `${salida}…`;
    };

    // ── Encabezados (se dibujan al final, una vez por página) ──
    const dibujarEncabezado = (pagina) => {
        if (pagina > 1) {
            fuente('bold', 10);
            texto(`${TITULO} · ${colegio} (continuación)`, MARGEN, 11);
            fuente('normal', 8, GRIS);
            texto(rango, anchoPagina - MARGEN, 11, { align: 'right' });
            doc.setDrawColor(230);
            doc.line(MARGEN, 14, anchoPagina - MARGEN, 14);
            return;
        }
        let xTitulo = MARGEN;
        if (logo) {
            const altoLogo = 14;
            doc.addImage(logo.data, 'PNG', MARGEN, 8, altoLogo * logo.proporcion, altoLogo, 'logo-luvan', 'FAST');
            xTitulo = MARGEN + (altoLogo * logo.proporcion) + 5;
        }
        fuente('bold', 15);
        texto(TITULO, xTitulo, 15);
        fuente('normal', 9, GRIS);
        texto(`${colegio} · ${rango}`, xTitulo, 21);
        fuente('normal', 8, GRIS);
        texto(generado, anchoPagina - MARGEN, 15, { align: 'right' });
        // Franja con los colores de la marca (verde → azul, como el logo)
        doc.setFillColor(VERDE_MARCA[0], VERDE_MARCA[1], VERDE_MARCA[2]);
        doc.rect(MARGEN, 25.5, anchoUtil / 2, 0.9, 'F');
        doc.setFillColor(AZUL_MARCA[0], AZUL_MARCA[1], AZUL_MARCA[2]);
        doc.rect(MARGEN + (anchoUtil / 2), 25.5, anchoUtil / 2, 0.9, 'F');
    };

    let y = INICIO_RESUMEN;
    const asegurarEspacio = (alto, margenInferior = MARGEN_INFERIOR) => {
        if (y + alto > altoPagina - margenInferior) {
            doc.addPage();
            y = INICIO_DETALLE;
        }
    };

    const titulo = (valor, x = MARGEN) => {
        fuente('bold', 10);
        texto(valor, x, y);
    };

    // ── Hoja de resumen ──
    const resumen = resumirReporte(report);
    const nivel = NIVEL[colorAsistencia(resumen.porcentaje)];

    titulo('Resumen del reporte');
    y += 4;

    // Tarjetas KPI
    const tarjetas = [
        { etiqueta: 'Viajes', valor: formatearNumero(resumen.viajes), color: TEXTO, detalle: `${formatearNumero(resumen.dias)} días · ${formatearNumero(resumen.rutas)} rutas` },
        { etiqueta: 'Marcas de asistencia', valor: formatearNumero(resumen.marcas), color: TEXTO, detalle: 'Cada alumno marcado presente o ausente en cada viaje' },
        { etiqueta: 'Asistencia', valor: `${resumen.porcentaje}%`, color: nivel, detalle: `${formatearNumero(resumen.presentes)} presentes y ${formatearNumero(resumen.ausentes)} ausentes` },
        { etiqueta: 'Alumnos distintos', valor: formatearNumero(resumen.alumnosDistintos), color: AZUL, detalle: `${formatearNumero(resumen.alumnosConAusencias)} con al menos una ausencia` },
    ];
    const espacio = 4;
    const anchoTarjeta = (anchoUtil - (espacio * (tarjetas.length - 1))) / tarjetas.length;
    const altoTarjeta = 25;
    tarjetas.forEach((tarjeta, i) => {
        const x = MARGEN + (i * (anchoTarjeta + espacio));
        doc.setDrawColor(BORDE);
        doc.setFillColor(255, 255, 255);
        doc.roundedRect(x, y, anchoTarjeta, altoTarjeta, 1.5, 1.5, 'FD');
        // Acento de color en el borde izquierdo
        doc.setFillColor(tarjeta.color[0], tarjeta.color[1], tarjeta.color[2]);
        doc.rect(x, y + 3, 0.9, altoTarjeta - 6, 'F');
        fuente('bold', 7, GRIS);
        texto(tarjeta.etiqueta.toUpperCase(), x + 4, y + 6.5);
        fuente('bold', 16, tarjeta.color);
        texto(tarjeta.valor, x + 4, y + 15);
        fuente('normal', 6.5, GRIS);
        texto(doc.splitTextToSize(tarjeta.detalle, anchoTarjeta - 7), x + 4, y + 20);
    });
    y += altoTarjeta + 8;

    // Filtros utilizados: tarjeta con dos filas de tres datos
    titulo('Filtros utilizados');
    y += 3;
    const filas = Object.fromEntries(describirFiltros({ colegio, desde: report?.startDate, hasta: report?.endDate, ...filtros }));
    const rejilla = [
        ['Colegio', 'Ciclo escolar', 'Rango de fechas'],
        ['Placa', 'Ruta', 'Horario'],
    ];
    const altoFila = 11;
    const anchoCol = anchoUtil / 3;
    doc.setDrawColor(BORDE);
    doc.setFillColor(255, 255, 255);
    doc.roundedRect(MARGEN, y, anchoUtil, (altoFila * rejilla.length) + 2, 1.5, 1.5, 'FD');
    rejilla.forEach((fila, r) => {
        fila.forEach((nombre, c) => {
            const x = MARGEN + 4 + (c * anchoCol);
            const yFila = y + 5 + (r * altoFila);
            fuente('bold', 6.5, GRIS);
            texto(nombre.toUpperCase(), x, yFila);
            fuente('bold', 9);
            texto(ajustar(filas[nombre] ?? EMPTY_VALUE, anchoCol - 6), x, yFila + 4.5);
        });
    });
    y += (altoFila * rejilla.length) + 10;

    // Resumen por ruta (con barra de asistencia)
    titulo('Resumen por ruta');
    y += 2;
    const sinRuta = (r) => (r.ruta === null ? 'Sin ruta' : `Ruta ${r.ruta}`);
    const negrita = (valor) => ({ content: String(valor), styles: { fontStyle: 'bold' } });
    doc.autoTable({
        startY: y,
        head: [['Ruta', 'Viajes', 'Alumnos distintos', 'Marcas', 'Presentes', 'Ausentes', 'Asistencia']],
        body: [
            ...resumen.porRuta.map((r) => [
                sinRuta(r), formatearNumero(r.viajes), formatearNumero(r.alumnosDistintos), formatearNumero(r.marcas),
                formatearNumero(r.presentes), formatearNumero(r.ausentes), `${r.porcentaje}%`,
            ]),
            [
                negrita('Total'), negrita(formatearNumero(resumen.viajes)), negrita(formatearNumero(resumen.alumnosDistintos)),
                negrita(formatearNumero(resumen.marcas)), negrita(formatearNumero(resumen.presentes)),
                negrita(formatearNumero(resumen.ausentes)), negrita(`${resumen.porcentaje}%`),
            ],
        ],
        theme: 'plain',
        styles: { fontSize: 8, cellPadding: 1.1, textColor: [30, 30, 30], lineColor: 235, lineWidth: 0 },
        headStyles: { fillColor: CABECERA, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
        alternateRowStyles: { fillColor: FILA_ALTERNA },
        columnStyles: {
            0: { cellWidth: 22 }, 1: { cellWidth: 18 }, 2: { cellWidth: 28 }, 3: { cellWidth: 24 }, 4: { cellWidth: 24 }, 5: { cellWidth: 22 }, 6: { cellWidth: 50 },
        },
        tableWidth: anchoUtil,
        margin: { left: MARGEN, right: MARGEN, top: INICIO_DETALLE, bottom: MARGEN_INFERIOR },
        willDrawCell: pintarFondoDeFilaContinuo(doc),
        didParseCell: (datos) => {
            if (datos.column.index >= 1 && datos.column.index <= 5) {
                datos.cell.styles.halign = 'right';
            }
            if (datos.column.index === 6 && datos.section === 'body') {
                datos.cell.styles.halign = 'right';
            }
            if (datos.section === 'body' && datos.row.index === resumen.porRuta.length) {
                datos.cell.styles.fillColor = FILA_TOTAL;
            }
        },
        didDrawCell: (datos) => {
            // Barra de asistencia a la izquierda de la celda (la cifra queda a la derecha)
            if (datos.section !== 'body' || datos.column.index !== 6 || datos.row.index >= resumen.porRuta.length) {
                return;
            }
            const pct = resumen.porRuta[datos.row.index].porcentaje;
            const anchoBarra = 28;
            const yBarra = datos.cell.y + (datos.cell.height / 2) - 1.1;
            doc.setFillColor(232, 234, 237);
            doc.rect(datos.cell.x + 2, yBarra, anchoBarra, 2.2, 'F');
            const relleno = NIVEL[colorAsistencia(pct)];
            doc.setFillColor(relleno[0], relleno[1], relleno[2]);
            doc.rect(datos.cell.x + 2, yBarra, anchoBarra * Math.min(Math.max(pct, 0), 100) / 100, 2.2, 'F');
        },
    });
    y = doc.lastAutoTable.finalY + 5;
    doc.setFontSize(7.5);
    const lineasNota = doc.splitTextToSize(NOTA_RESUMEN, anchoUtil);
    // La nota puede usar el espacio hasta el pie (a 6 mm del borde), no solo hasta el margen de las tablas.
    asegurarEspacio((lineasNota.length * 3.4) + 2, 12);
    fuente('normal', 7.5, GRIS);
    texto(lineasNota, MARGEN, y);
    y += (lineasNota.length * 3.4) + 2;

    // Cómo se ordena la información del detalle
    const lineasOrden = doc.splitTextToSize(NOTA_ORDEN, anchoUtil);
    asegurarEspacio((lineasOrden.length * 3.4) + 6, 12);
    fuente('bold', 7.5, GRIS);
    texto('Orden de la información', MARGEN, y);
    y += 3.4;
    fuente('normal', 7.5, GRIS);
    texto(lineasOrden, MARGEN, y);

    // El detalle por día empieza en una página nueva.
    doc.addPage();
    y = INICIO_DETALLE;

    // ── Detalle por día ──
    (report?.days || []).forEach((dia, indiceDia) => {
        // Cada día empieza en página nueva (el primero ya está en la que abrió el detalle).
        if (indiceDia > 0) {
            doc.addPage();
            y = INICIO_DETALLE;
        }
        const pctDia = dia.totalAlumnos > 0 ? Math.round((dia.totalPresentes / dia.totalAlumnos) * 1000) / 10 : 0;
        doc.setFillColor(FONDO_DIA[0], FONDO_DIA[1], FONDO_DIA[2]);
        doc.roundedRect(MARGEN, y - 5.2, anchoUtil, 8, 1.5, 1.5, 'F');
        fuente('bold', 10.5);
        texto(`${DIAS_SEMANA[dia.day] || dia.day} ${formatDate(dia.date)}`, MARGEN + 3, y);
        fuente('bold', 9, NIVEL[colorAsistencia(pctDia)]);
        texto(`${formatearNumero(dia.totalPresentes)} de ${formatearNumero(dia.totalAlumnos)} alumnos presentes · ${pctDia}%`, anchoPagina - MARGEN - 3, y, { align: 'right' });
        y += 8;

        // Cuadrícula del día: una fila por ruta, una columna por horario (presentes de total, con el color del nivel de asistencia).
        const cuadricula = resumirDia(dia, horarios);
        if (cuadricula.filas.length > 1) {
            asegurarEspacio(30);
            fuente('bold', 8.5);
            texto('Resumen del día por ruta y horario', MARGEN, y);
            y += 2;
            const anchoRuta = 22;
            const anchoTotal = 36;
            const anchoHorario = (anchoUtil - anchoRuta - anchoTotal) / Math.max(cuadricula.columnas.length, 1);
            const estilosColumnas = { 0: { cellWidth: anchoRuta }, [cuadricula.columnas.length + 1]: { cellWidth: anchoTotal, halign: 'right' } };
            cuadricula.columnas.forEach((_, indice) => {
                estilosColumnas[indice + 1] = { cellWidth: anchoHorario, halign: 'center' };
            });
            doc.autoTable({
                startY: y,
                head: [[
                    'Ruta',
                    ...cuadricula.columnas.map((c) => `${c.nombre || EMPTY_VALUE}${c.hora ? ` (${formatClock(c.hora)})` : ''}`),
                    'Total de la ruta',
                ]],
                body: cuadricula.filas.map((fila) => [
                    fila.ruta ? `Ruta ${fila.ruta}` : 'Sin ruta',
                    ...fila.celdas.map((celda) => (celda ? `${celda.presentes} de ${celda.total}` : '—')),
                    `${fila.presentes} de ${fila.total} · ${fila.porcentaje}%`,
                ]),
                theme: 'plain',
                styles: { fontSize: 7.5, cellPadding: 1, textColor: [30, 30, 30] },
                headStyles: { fillColor: CABECERA, textColor: 255, fontStyle: 'bold', fontSize: 7, halign: 'center' },
                alternateRowStyles: { fillColor: FILA_ALTERNA },
                columnStyles: estilosColumnas,
                tableWidth: anchoUtil,
                margin: { left: MARGEN, right: MARGEN, top: INICIO_DETALLE, bottom: MARGEN_INFERIOR },
                willDrawCell: pintarFondoDeFilaContinuo(doc),
                didParseCell: (datos) => {
                    if (datos.section === 'head' && datos.column.index === 0) {
                        datos.cell.styles.halign = 'left';
                    }
                    if (datos.section !== 'body' || datos.column.index === 0) {
                        return;
                    }
                    const fila = cuadricula.filas[datos.row.index];
                    const ultima = datos.column.index === cuadricula.columnas.length + 1;
                    const celda = ultima ? fila : fila.celdas[datos.column.index - 1];
                    if (!celda) {
                        datos.cell.styles.textColor = 170;
                        return;
                    }
                    const nivel = NIVEL[colorAsistencia(ultima ? fila.porcentaje : porcentajeCelda(celda))];
                    datos.cell.styles.textColor = nivel;
                    datos.cell.styles.fontStyle = ultima ? 'bold' : 'normal';
                },
            });
            y = doc.lastAutoTable.finalY + 7;
        }

        // Un encabezado por ruta; debajo, un viaje por horario (ya vienen ordenados por ruta y hora de salida).
        const rutasDelDia = [];
        ordenarViajes(dia.trips, horarios).forEach((viaje) => {
            const clave = viaje.routeNumber ? String(viaje.routeNumber).trim() : '';
            const ultima = rutasDelDia[rutasDelDia.length - 1];
            if (ultima?.clave === clave) {
                ultima.viajes.push(viaje);
            } else {
                rutasDelDia.push({ clave, viajes: [viaje] });
            }
        });

        const hayCuadricula = cuadricula.filas.length > 1;
        rutasDelDia.forEach((ruta, indiceRuta) => {
            // Cada ruta empieza en página nueva. Excepción: en un día con una sola ruta (sin cuadrícula) la ruta
            // sigue al banner del día, para no dejar una página con solo el banner.
            if (indiceRuta > 0 || hayCuadricula) {
                doc.addPage();
                y = INICIO_DETALLE;
            }
            const totalRuta = ruta.viajes.reduce((suma, viaje) => suma + (Number(viaje.totalAlumnos) || 0), 0);
            const presentesRuta = ruta.viajes.reduce((suma, viaje) => suma + (Number(viaje.alumnosPresentes) || 0), 0);
            const pctRuta = totalRuta > 0 ? Math.round((presentesRuta / totalRuta) * 1000) / 10 : 0;
            doc.setFillColor(CABECERA[0], CABECERA[1], CABECERA[2]);
            doc.rect(MARGEN, y - 4, 1.6, 6.2, 'F');
            fuente('bold', 10);
            texto(ruta.clave ? `Ruta ${ruta.clave}` : 'Sin ruta', MARGEN + 4, y);
            fuente('normal', 8, GRIS);
            texto(`${formatearNumero(presentesRuta)} de ${formatearNumero(totalRuta)} presentes · ${pctRuta}%`, anchoPagina - MARGEN - 3, y, { align: 'right' });
            doc.setDrawColor(225, 228, 232);
            doc.line(MARGEN, y + 2.6, anchoPagina - MARGEN, y + 2.6);
            y += 8;

            ruta.viajes.forEach((viaje) => {
                asegurarEspacio(24);
                // Horario en negrita; el resto del viaje, en gris
                const horaSalida = horarioDeViaje(viaje, horarios)?.hora;
                const principal = `${nombreHorario(viaje, horarios) || EMPTY_VALUE}${horaSalida ? ` (${formatClock(horaSalida)})` : ''}`;
                fuente('bold', 9);
                texto(principal, MARGEN, y);
                const anchoPrincipal = doc.getTextWidth(principal);
                fuente('normal', 7.5, GRIS);
                texto([
                    `Registrado ${formatClock(moment.parseZone(viaje.registeredAt).format('HH:mm'))}`,
                    `Monitora: ${textoOVacio(viaje.monitora)}`,
                    `Placa: ${textoOVacio(viaje.plate)}`,
                    `${viaje.alumnosPresentes} de ${viaje.totalAlumnos} presentes`,
                ].join(' · '), MARGEN + anchoPrincipal + 3, y);
                y += 2;
                if (viaje.sinFoto || viaje.fotoReconstruidaEn) {
                    // Sin foto de lo vigente en ese momento: se muestran datos actuales (o tomados después, si la foto se reconstruyó).
                    const origen = viaje.fotoReconstruidaEn
                        ? `los del ${moment.tz(viaje.fotoReconstruidaEn, 'America/Guatemala').format('DD/MM/YYYY')}`
                        : 'los actuales';
                    fuente('italic', 7, [180, 83, 9]);
                    texto(`Registro anterior al guardado completo: grado, parada y hora de parada son ${origen}.`, MARGEN, y + 1.8);
                    y += 3.6;
                }

                const alumnos = ordenarAlumnosPorParada(viaje.students || []);
                const cuerpo = alumnos.length > 0
                    ? alumnos.map((alumno) => [
                        alumno.name,
                        textoOVacio(alumno.grade),
                        textoOVacio(alumno.stop),
                        alumno.stopTime ? formatClock(alumno.stopTime) : EMPTY_VALUE,
                        alumno.present ? 'Presente' : 'Ausente',
                    ])
                    : [[{ content: 'Sin lista de alumnos', colSpan: 5, styles: { halign: 'center', textColor: 120 } }]];

                doc.autoTable({
                    startY: y,
                    head: [['Nombre', 'Grado', 'Parada', 'Hora parada', 'Estado']],
                    body: cuerpo,
                    theme: 'plain',
                    styles: { fontSize: 8, cellPadding: 1.4, textColor: [30, 30, 30] },
                    headStyles: { fillColor: CABECERA, textColor: 255, fontStyle: 'bold', fontSize: 7.5 },
                    alternateRowStyles: { fillColor: FILA_ALTERNA },
                    columnStyles: {
                        0: { cellWidth: 62 }, 1: { cellWidth: 24 }, 2: { cellWidth: 56 }, 3: { cellWidth: 22, halign: 'center' }, 4: { cellWidth: 24, halign: 'center' },
                    },
                    tableWidth: anchoUtil,
                    margin: { left: MARGEN, right: MARGEN, top: INICIO_DETALLE, bottom: MARGEN_INFERIOR },
                    willDrawCell: pintarFondoDeFilaContinuo(doc),
                    didParseCell: (datos) => {
                        if (datos.section === 'head' && datos.column.index >= 3) {
                            datos.cell.styles.halign = 'center';
                        }
                        if (datos.section !== 'body') {
                            return;
                        }
                        const ausente = datos.row.raw?.[4] === 'Ausente';
                        if (ausente) {
                            datos.cell.styles.fillColor = AUSENTE_FONDO;
                        }
                        if (datos.column.index === 4 && datos.cell.raw === 'Ausente') {
                            datos.cell.styles.textColor = AUSENTE;
                            datos.cell.styles.fontStyle = 'bold';
                        }
                        if (datos.column.index === 4 && datos.cell.raw === 'Presente') {
                            datos.cell.styles.textColor = PRESENTE;
                        }
                    },
                });
                y = doc.lastAutoTable.finalY + 7;
            });
        });

    });

    // ── Encabezado y pie, una vez por página (incluidas las que agregan asegurarEspacio y autoTable) ──
    const totalPaginas = doc.internal.getNumberOfPages();
    for (let pagina = 1; pagina <= totalPaginas; pagina++) {
        doc.setPage(pagina);
        dibujarEncabezado(pagina);
        fuente('normal', 8, [150, 150, 150]);
        texto(NOTA_PIE, MARGEN, altoPagina - 6);
        texto(`Página ${pagina} de ${totalPaginas}`, anchoPagina - MARGEN, altoPagina - 6, { align: 'right' });
    }

    doc.save(nombreArchivoReporte(colegio, report?.startDate, report?.endDate));
}

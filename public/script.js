const modal = document.getElementById("modalRegistros");
const btnRegistros = document.getElementById("btnRegistros");
const cerrarModal = document.getElementById("cerrarModal");
const tablaModal = document.getElementById("tablaModal");
const tablaEncabezado = document.getElementById("tablaEncabezado");
const selectorPestana = document.getElementById("selectorPestana");
const ec = document.getElementById("ec");
const estadoEC = document.getElementById("estadoEC");

let pestañaActual = "ph";

let filtroActual = "TODOS";
const NIVEL_ADC_UMBRAL = 1500;
const NIVEL_ADC_MAX = 4095;
const NIVEL_PORCENTAJE_UMBRAL =
    (NIVEL_ADC_UMBRAL / NIVEL_ADC_MAX) * 100;

const conexion = document.getElementById("conexion");
const ph = document.getElementById("ph");
const tempAgua = document.getElementById("tempAgua");
const tempAmbiente = document.getElementById("tempAmbiente");
const humedad = document.getElementById("humedad");
const nivelTanque = document.getElementById("nivelTanque");
const nivelTexto = document.getElementById("nivelTexto");
const nivelDescripcion = document.getElementById("nivelDescripcion");
const voltaje = document.getElementById("voltaje");
const estado = document.getElementById("estado");
const hora = document.getElementById("hora");

function determinarEstadoPH(phValue) {
    const valor = Number(phValue);
    if (isNaN(valor)) {
        return "Esperando...";
    }
    if (valor >= 5.5 && valor <= 6.5) {
        return "🟢 Óptimo";
    }
    if (valor > 6.5 && valor <= 7.5) {
        return "🟡 Aceptable";
    }
    return "🔴 Peligro";
}

function determinarEstadoTemperaturaAgua(temperatura) {
    if (temperatura === null || temperatura === undefined || temperatura === "") {
        return "--";
    }

    const valor = Number(temperatura);
    if (!Number.isFinite(valor)) {
        return "--";
    }
    if (valor >= 18 && valor <= 24) {
        return "OPTIMO";
    }
    if ((valor >= 16 && valor < 18) || (valor > 24 && valor <= 26)) {
        return "ACEPTABLE";
    }
    return "PELIGRO";
}

function obtenerEstadoNivelAgua(valor) {
    if (valor === null || valor === undefined || valor === "") {
        return "--";
    }

    const nivel = Number(valor);
    if (!Number.isFinite(nivel)) {
        return "--";
    }

    return nivel > NIVEL_PORCENTAJE_UMBRAL ? "Alto" : "Bajo";
}

let ultimoDato = Date.now();
let conexionState = "offline";
const tablaLogs = document.querySelector("#tablaLogs tbody");
const socket = io();
window.hidroponiaSocket = socket;
let ultimoRegistro = null;

const btnAlertas = document.getElementById("btnAlertas");
const modalAlertas = document.getElementById("modalAlertas");
const cerrarAlertas = document.getElementById("cerrarAlertas");
const alertasModalLista = document.getElementById("alertasModalLista");
const alertasModalHistorial = document.getElementById("alertasModalHistorial");
const alertasMini = document.getElementById("alertasMini");
const estadoCultivo = document.getElementById("estadoCultivo");
const estadoCultivoTitulo = document.getElementById("estadoCultivoTitulo");
const estadoCultivoDetalle = document.getElementById("estadoCultivoDetalle");
const estadoCultivoActualizacion = document.getElementById("estadoCultivoActualizacion");
const btnResumenAlertas = document.getElementById("btnResumenAlertas");
const activadoresModal = new WeakMap();

function abrirModalAccesible(modalElemento, activador) {
    activadoresModal.set(modalElemento, activador);
    modalElemento.style.display = "flex";
    modalElemento.querySelector(".close")?.focus();
}

function cerrarModalAccesible(modalElemento) {
    modalElemento.style.display = "none";
    activadoresModal.get(modalElemento)?.focus();
    activadoresModal.delete(modalElemento);
}

document.addEventListener("keydown", (event) => {
    const modalAbierto = [modalAlertas, modal].find((elemento) =>
        elemento && elemento.style.display === "flex"
    );
    if (!modalAbierto) return;

    if (event.key === "Escape") {
        cerrarModalAccesible(modalAbierto);
        return;
    }

    if (event.key !== "Tab") return;

    const elementosEnfocables = Array.from(modalAbierto.querySelectorAll(
        "button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])"
    )).filter((elemento) => elemento.getClientRects().length > 0);
    if (elementosEnfocables.length === 0) {
        event.preventDefault();
        return;
    }

    const primero = elementosEnfocables[0];
    const ultimo = elementosEnfocables[elementosEnfocables.length - 1];
    if (event.shiftKey && (document.activeElement === primero || !modalAbierto.contains(document.activeElement))) {
        event.preventDefault();
        ultimo.focus();
    } else if (!event.shiftKey && (document.activeElement === ultimo || !modalAbierto.contains(document.activeElement))) {
        event.preventDefault();
        primero.focus();
    }
});

const alertasActivas = new Map();
const historialAlertas = [];
let notificacionesMuteadas = true;
let filtroAlertas = "todos";

const iconosSensor = {
    ph: "🧪",
    ec: "⚡",
    tempAgua: "💧",
    tempAmbiente: "🌤️",
    humedad: "💦",
    nivel: "🚰"
};

function obtenerIconoAlerta(sensorKey, nivel) {
    const base = iconosSensor[sensorKey] || "📌";
    if (nivel === "warning") return `⚠️ ${base}`;
    if (nivel === "danger") return `⛔ ${base}`;
    return `✅ ${base}`;
}

function formatearValor(valor, unidad, decimales = 2) {
    if (valor === null || valor === undefined || Number.isNaN(Number(valor))) {
        return "--";
    }
    const numero = Number(valor);
    const texto = Number.isInteger(numero) ? numero.toString() : numero.toFixed(decimales).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
    return `${texto}${unidad}`;
}

function renderizarHistorialEnContenedor(contenedor) {
    if (!contenedor) return;

    if (historialAlertas.length === 0) {
        contenedor.innerHTML = '<li class="success">Sin alertas recientes.</li>';
        return;
    }

    contenedor.innerHTML = historialAlertas
        .map(item => `<li class="${item.nivel}">${item.hora} — ${item.mensaje}</li>`)
        .join("");
}

function agregarHistorial(mensaje, nivel) {
    const ahora = new Date();
    const hora = ahora.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    const entrada = {
        hora,
        mensaje,
        nivel
    };

    historialAlertas.unshift(entrada);
    historialAlertas.splice(8);

    renderizarHistorialEnContenedor(alertasModalHistorial);
}

function limpiarHistorialAlertas() {
    historialAlertas.length = 0;
    renderizarHistorialEnContenedor(alertasModalHistorial);
}

function renderizarAlertas() {
    const alertas = Array.from(alertasActivas.values());
    const alertasFiltradas = filtroAlertas === "todos" 
        ? alertas 
        : alertas.filter(a => a.nivel === filtroAlertas);

    if (alertasMini) {
        alertasMini.textContent = alertas.length === 0 ? "Sin alertas" : `${alertas.length} activas`;
        alertasMini.style.background = alertas.length === 0 ? "rgba(34,197,94,0.12)" : "rgba(245,158,11,0.12)";
        alertasMini.style.borderColor = alertas.length === 0 ? "rgba(34,197,94,0.25)" : "rgba(245,158,11,0.38)";
        alertasMini.style.color = alertas.length === 0 ? "#86efac" : "#fcd34d";
    }

    if (alertasModalLista) {
        if (alertasFiltradas.length === 0) {
            alertasModalLista.innerHTML = '<div class="alerta info">✅ Sin alertas en esta categoría</div>';
        } else {
            alertasModalLista.innerHTML = alertasFiltradas
                .map(alerta => `<div class="alerta ${alerta.nivel}">${alerta.icono} ${alerta.mensaje}</div>`)
                .join("");
        }
    }

    actualizarResumenCultivo();
}

function actualizarResumenCultivo() {
    if (!estadoCultivo) return;

    let clase = "waiting";
    let titulo = "Esperando conexión";
    let detalle = "Esperando la primera lectura del sistema.";
    let actualizacion = "Sin lecturas";

    if (conexionState === "offline") {
        if (ultimoRegistro) {
            clase = "offline";
            titulo = "Sin conexión";
            detalle = "No llegan lecturas nuevas desde hace más de 15 segundos.";
            actualizacion = ultimoRegistro.hora ? `Última lectura: ${ultimoRegistro.hora}` : "Conexión interrumpida";
        }
    } else if (ultimoRegistro) {
        const sensores = ["ph", "ec", "tempAgua", "tempAmbiente", "humedad", "nivel"];
        const lecturaCompleta = sensores.every((sensor) => {
            const valor = ultimoRegistro[sensor];
            return valor !== null && valor !== undefined && valor !== "" && Number.isFinite(Number(valor));
        });
        const alertas = Array.from(alertasActivas.values()).sort((a, b) =>
            (a.nivel === "danger" ? 0 : 1) - (b.nivel === "danger" ? 0 : 1)
        );

        actualizacion = ultimoRegistro.hora ? `Última lectura: ${ultimoRegistro.hora}` : "Lectura recibida";

        if (alertas.length > 0) {
            const principal = alertas[0];
            clase = principal.nivel === "danger" ? "danger" : "warning";
            titulo = principal.nivel === "danger" ? "Atención necesaria" : "Revisar el cultivo";
            detalle = principal.mensaje;
            if (alertas.length > 1) detalle += ` · ${alertas.length - 1} alerta(s) más`;
        } else if (lecturaCompleta) {
            clase = "stable";
            titulo = "Cultivo estable";
            detalle = "Sensores dentro de los rangos configurados.";
        } else {
            detalle = "Faltan datos de uno o más sensores para confirmar el estado.";
        }
    }

    estadoCultivo.className = `estado-cultivo estado-cultivo--${clase}`;
    estadoCultivoTitulo.textContent = titulo;
    estadoCultivoDetalle.textContent = detalle;
    estadoCultivoActualizacion.textContent = actualizacion;
}

function evaluarAlertaSensor(clave, valor, config) {
    if (valor === null || valor === undefined || Number.isNaN(Number(valor))) {
        return null;
    }

    const numero = Number(valor);

    if (config.rangoNormal(numero)) {
        return null;
    }

    if (config.rangoAdvertencia(numero)) {
        return {
            nivel: "warning",
            icono: obtenerIconoAlerta(clave, "warning"),
            mensaje: `${config.alertaAdvertencia(numero)}`
        };
    }

    return {
        nivel: "danger",
        icono: obtenerIconoAlerta(clave, "danger"),
        mensaje: `${config.alertaPeligro(numero)}`
    };
}

function actualizarAlertas(datos) {
    const claves = [
        {
            key: "ph",
            value: Number(datos.ph),
            label: "pH",
            config: {
                rangoNormal: (v) => v >= 5.5 && v <= 6.5,
                rangoAdvertencia: (v) => (v > 6.5 && v <= 7.5) || (v >= 4.8 && v < 5.5),
                alertaAdvertencia: (v) => `pH fuera del rango óptimo — ${formatearValor(v, "", 2)}`,
                alertaPeligro: (v) => `pH crítico — ${formatearValor(v, "", 2)}`
            }
        },
        {
            key: "ec",
            value: Number(datos.ec),
            label: "EC",
            config: {
                rangoNormal: (v) => v >= 1.5 && v <= 2.2,
                rangoAdvertencia: (v) => (v >= 1.2 && v < 1.5) || (v > 2.2 && v <= 2.6),
                alertaAdvertencia: (v) => `EC fuera del rango óptimo — ${formatearValor(v, " mS/cm", 2)}`,
                alertaPeligro: (v) => `EC crítica — ${formatearValor(v, " mS/cm", 2)}`
            }
        },
        {
            key: "tempAmbiente",
            value: Number(datos.tempAmbiente),
            label: "Temperatura ambiente",
            config: {
                rangoNormal: (v) => v >= 18 && v <= 28,
                rangoAdvertencia: (v) => (v >= 15 && v < 18) || (v > 28 && v <= 32),
                alertaAdvertencia: (v) => `Temperatura ambiente elevada — ${formatearValor(v, " °C", 1)}`,
                alertaPeligro: (v) => `Temperatura ambiente crítica — ${formatearValor(v, " °C", 1)}`
            }
        },
        {
            key: "humedad",
            value: Number(datos.humedad),
            label: "Humedad",
            config: {
                rangoNormal: (v) => v >= 50 && v <= 80,
                rangoAdvertencia: (v) => (v >= 40 && v < 50) || (v > 80 && v <= 90),
                alertaAdvertencia: (v) => `Humedad fuera de rango — ${formatearValor(v, " %", 1)}`,
                alertaPeligro: (v) => `Humedad crítica — ${formatearValor(v, " %", 1)}`
            }
        },
        {
            key: "nivel",
            value: Number(datos.nivel),
            label: "Nivel de agua",
            config: {
                rangoNormal: (v) => v > NIVEL_PORCENTAJE_UMBRAL,
                rangoAdvertencia: (v) => v >= 30 && v <= NIVEL_PORCENTAJE_UMBRAL,
                alertaAdvertencia: () => "Nivel de agua bajo",
                alertaPeligro: () => "Nivel de agua bajo — crítico"
            }
        }
    ];

    claves.forEach(({ key, value, config, label }) => {
        const alerta = evaluarAlertaSensor(key, value, config);
        const activaAnterior = alertasActivas.get(key);
        const nivelAnterior = activaAnterior ? activaAnterior.nivel : null;
        const nivelActual = alerta ? alerta.nivel : null;

        if (!alerta) {
            if (activaAnterior) {
                alertasActivas.delete(key);
                agregarHistorial(`🟢 ${label} normalizado — ${formatearValor(value, key === "nivel" ? " %" : key === "ph" ? "" : key.includes("temp") ? " °C" : key === "ec" ? " mS/cm" : key === "humedad" ? " %" : "", key === "ph" ? 2 : key === "ec" ? 2 : key === "tempAgua" || key === "tempAmbiente" ? 1 : key === "nivel" ? 0 : 1)}`, "success");
                
                // Mostrar notificación de recuperación
                if (window.mostrarNotificacionAlerta) {
                    const recuperacion = {
                        key,
                        label,
                        nivel: "success",
                        icono: "✅",
                        mensaje: `${label} normalizado — ${formatearValor(value, key === "nivel" ? " %" : key === "ph" ? "" : key.includes("temp") ? " °C" : key === "ec" ? " mS/cm" : key === "humedad" ? " %" : "", key === "ph" ? 2 : key === "ec" ? 2 : key === "tempAgua" || key === "tempAmbiente" ? 1 : key === "nivel" ? 0 : 1)}`
                    };
                    window.mostrarNotificacionAlerta(recuperacion, true);
                }
            }
            return;
        }

        const texto = alerta.mensaje;
        const proximamente = {
            key,
            nivel: alerta.nivel,
            icono: alerta.icono,
            mensaje: texto,
            label
        };

        const anterior = alertasActivas.get(key);
        if (!anterior || anterior.nivel !== alerta.nivel || anterior.mensaje !== texto) {
            alertasActivas.set(key, proximamente);

            if (!anterior) {
                agregarHistorial(`${alerta.icono} ${texto}`, alerta.nivel === "danger" ? "danger" : "warning");
                
                // Mostrar notificación para alerta NUEVA
                if (window.mostrarNotificacionAlerta) {
                    window.mostrarNotificacionAlerta(proximamente, false);
                }
            } else if (anterior.nivel !== alerta.nivel) {
                agregarHistorial(`${alerta.icono} ${texto}`, alerta.nivel === "danger" ? "danger" : "warning");
                
                // Mostrar notificación si cambió el nivel de gravedad
                if (window.mostrarNotificacionAlerta) {
                    window.mostrarNotificacionAlerta(proximamente, false);
                }
            }
        }
    });

    renderizarAlertas();
}

if (btnAlertas && modalAlertas) {
    btnAlertas.addEventListener("click", (event) => {
        abrirModalAccesible(modalAlertas, event.currentTarget);
    });
}

if (btnResumenAlertas && modalAlertas) {
    btnResumenAlertas.addEventListener("click", (event) => {
        abrirModalAccesible(modalAlertas, event.currentTarget);
    });
}

if (cerrarAlertas && modalAlertas) {
    cerrarAlertas.addEventListener("click", () => {
        cerrarModalAccesible(modalAlertas);
    });
}

// Event listeners para filtros de alertas
const filtrosBtns = document.querySelectorAll(".filtro-btn");
filtrosBtns.forEach(btn => {
    btn.addEventListener("click", (e) => {
        filtrosBtns.forEach(b => b.classList.remove("filtro-activo"));
        e.target.classList.add("filtro-activo");
        filtroAlertas = e.target.dataset.filtro;
        renderizarAlertas();
    });
});

// Event listener para mute de notificaciones
const btnMuteNotificaciones = document.getElementById("btnMuteNotificaciones");

async function actualizarEstadoBotonNotificaciones() {
    if (!btnMuteNotificaciones) return;

    const tieneSoporte = "Notification" in window && "serviceWorker" in navigator && "PushManager" in window;
    const permiso = tieneSoporte ? Notification.permission : "denied";

    let suscripcionActiva = false;

    if (permiso === "granted" && "serviceWorker" in navigator) {
        try {
            const registro = await navigator.serviceWorker.ready;
            suscripcionActiva = !!(await registro.pushManager.getSubscription());
        } catch (error) {
            console.warn("No se pudo leer la suscripción Push:", error);
            suscripcionActiva = false;
        }
    }

    notificacionesMuteadas = !(permiso === "granted" && suscripcionActiva);

    if (notificacionesMuteadas) {
        btnMuteNotificaciones.classList.add("mute-activo");
        btnMuteNotificaciones.textContent = "🔇";
        btnMuteNotificaciones.setAttribute("title", permiso === "granted" ? "Activar notificaciones" : "Permitir notificaciones");
        return;
    }

    btnMuteNotificaciones.classList.remove("mute-activo");
    btnMuteNotificaciones.textContent = "🔊";
    btnMuteNotificaciones.setAttribute("title", "Silenciar notificaciones");
}

if (btnMuteNotificaciones) {
    actualizarEstadoBotonNotificaciones();

    btnMuteNotificaciones.addEventListener("click", async () => {
        if (notificacionesMuteadas) {
            if (window.activarNotificacionesPush) {
                const resultado = await window.activarNotificacionesPush();
                if (!resultado.ok) {
                    const motivo = resultado.motivo;
                    const mensaje = motivo === "denied"
                        ? "Notificaciones bloqueadas en el navegador"
                        : motivo === "vapid_missing"
                            ? "Falta configurar VAPID en el servidor"
                            : motivo === "unsupported"
                                ? "Este navegador no soporta notificaciones Push"
                                : "No se pudieron activar las notificaciones";

                    btnMuteNotificaciones.classList.add("mute-activo");
                    btnMuteNotificaciones.textContent = "🔇";
                    btnMuteNotificaciones.setAttribute("title", mensaje);
                    notificacionesMuteadas = true;
                    socket.emit("guardarEvento", "⚠️ Activación de notificaciones fallida");
                    return;
                }
            }

            await actualizarEstadoBotonNotificaciones();
            if (!notificacionesMuteadas) {
                socket.emit("guardarEvento", "🔊 Notificaciones activadas");
            }
            return;
        }

        try {
            const registro = await navigator.serviceWorker.ready;
            const suscripcion = await registro.pushManager.getSubscription();
            if (suscripcion) {
                await suscripcion.unsubscribe();
                await fetch("/api/push/unsubscribe", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ endpoint: suscripcion.endpoint })
                });
            }
        } catch (error) {
            console.warn("No se pudo desactivar la suscripción Push:", error);
        }

        notificacionesMuteadas = true;
        btnMuteNotificaciones.classList.add("mute-activo");
        btnMuteNotificaciones.textContent = "🔇";
        btnMuteNotificaciones.setAttribute("title", "Activar notificaciones");
        socket.emit("guardarEvento", "🔇 Notificaciones silenciadas");
    });
}

window.addEventListener("click", (e) => {
    if (e.target === modalAlertas) {
        cerrarModalAccesible(modalAlertas);
    }

    if (e.target === modal) {
        cerrarModalAccesible(modal);
    }
});

socket.on("phData", (data) => {

    ultimoDato = Date.now();
    ultimoRegistro = data;

    if (conexionState !== "online") {
        conexionState = "online";
        conexion.innerHTML = "🟢 Arduino conectado";
        conexion.className = "conexion online";
        socket.emit("guardarEvento", "🟢 Arduino conectado");
    }

    const phValor = Number(data.ph);
    const ecValor = Number(data.ec);
    const tempAguaValor = Number(data.tempAgua);
    const tempAmbienteValor = Number(data.tempAmbiente);
    const humedadValor = Number(data.humedad);
    const nivelValor = Number(data.nivel);
    const nivelTextoRegistro = obtenerEstadoNivelAgua(data.nivel);
    const voltajeValor = Number(data.voltaje);
    const estadoPH = determinarEstadoPH(phValor);

    actualizarAlertas(data);

    ph.innerHTML = isNaN(phValor) ? "--" : phValor.toFixed(2);
    estado.innerHTML = estadoPH;

    actualizarGrafico(data);
    // ======================
// CONDUCTIVIDAD ELÉCTRICA
// ======================

    ec.innerHTML = isNaN(ecValor) ? "--" : ecValor.toFixed(2) + " mS/cm";

if(ecValor >= 1.0 && ecValor <= 2.0){

    estadoEC.innerHTML = "🟢 Óptima";
    estadoEC.style.color = "#00ff99";

}
else if(ecValor >= 1.0 && ecValor < 1.2){

    estadoEC.innerHTML = "🟡 Baja";
    estadoEC.style.color = "#ffd54f";

}
else{

    estadoEC.innerHTML = "🔴 Fuera de rango";
    estadoEC.style.color = "#ff5f5f";

}

// ======================
// TEMPERATURA DEL AGUA
// ======================

tempAgua.innerHTML = isNaN(tempAguaValor) ? "--" : tempAguaValor.toFixed(1) + " °C";

// ======================
// TEMPERATURA AMBIENTE
// ======================

tempAmbiente.innerHTML = isNaN(tempAmbienteValor) ? "--" : tempAmbienteValor.toFixed(1) + " °C";

humedad.innerHTML = isNaN(humedadValor) ? "--" : humedadValor.toFixed(1) + " %";

// ======================
// NIVEL DEL AGUA
// ======================

if (Number.isFinite(nivelValor)) {
    const nivelAlto = nivelValor > NIVEL_PORCENTAJE_UMBRAL;
    const estadoNivel = nivelAlto ? "alto" : "bajo";
    nivelTexto.textContent = nivelAlto ? "Alto" : "Bajo";
    nivelTexto.className = `nivel-estado nivel-estado--${estadoNivel}`;
    nivelTanque.className = `nivel-tanque nivel-tanque--${estadoNivel}`;
    nivelTanque.setAttribute("aria-label", `Depósito con nivel ${estadoNivel}`);
    nivelDescripcion.textContent = nivelAlto ? "Nivel suficiente" : "Revisar depósito";
} else {
    nivelTexto.textContent = "--";
    nivelTexto.className = "nivel-estado nivel-estado--sin-dato";
    nivelTanque.className = "nivel-tanque nivel-tanque--sin-dato";
    nivelTanque.setAttribute("aria-label", "Sin lectura del nivel de agua");
    nivelDescripcion.textContent = "Esperando lectura";
}

    if (voltaje) {
        voltaje.innerHTML = isNaN(voltajeValor) ? "--" : voltajeValor.toFixed(2) + " V";
    }

    hora.innerHTML = data.hora || "--:--:--";

    const fila = document.createElement("tr");

    fila.innerHTML = `
        <td>${data.fecha || "--/--/----"} ${data.hora || "--:--:--"}</td>
        <td>${isNaN(phValor) ? "--" : phValor.toFixed(2)}</td>
        <td>${isNaN(voltajeValor) ? "--" : voltajeValor.toFixed(2) + " V"}</td>
        <td>${isNaN(ecValor) ? "--" : ecValor.toFixed(2) + " mS/cm"}</td>
        <td>${isNaN(tempAguaValor) ? "--" : tempAguaValor.toFixed(1) + " °C"}</td>
        <td>${isNaN(tempAmbienteValor) ? "--" : tempAmbienteValor.toFixed(1) + " °C"}</td>
        <td>${nivelTextoRegistro}</td>
    `;

    tablaLogs.prepend(fila);

    while (tablaLogs.rows.length > 100) {

        tablaLogs.deleteRow(100);

    }

});

setInterval(() => {

    if (Date.now() - ultimoDato > 15000) {

        if (conexionState !== "offline") {
            conexionState = "offline";
            conexion.innerHTML = "🔴 Arduino desconectado";
            conexion.className = "conexion offline";
            socket.emit("guardarEvento", "🔴 Arduino desconectado");
            actualizarResumenCultivo();
        }

    }

}, 1000);

btnRegistros.onclick = (event) => {

    abrirModalAccesible(modal, event.currentTarget);

    actualizarTabla();

}

cerrarModal.onclick = () => {

    cerrarModalAccesible(modal);

}

function cambiarPestanaRegistros(nombrePestana) {
    const activeTab = document.querySelector(".tabs .active");
    if (activeTab) {
        activeTab.classList.remove("active");
    }

    document.querySelector(`.tabs .tab[data-tab="${nombrePestana}"]`)?.classList.add("active");
    pestañaActual = nombrePestana;
    if (selectorPestana) {
        selectorPestana.value = nombrePestana;
    }
    actualizarTabla();
}

document.querySelectorAll(".tab").forEach((tab) => {
    tab.addEventListener("click", () => cambiarPestanaRegistros(tab.dataset.tab));
});

if (selectorPestana) {
    selectorPestana.addEventListener("change", () => {
        cambiarPestanaRegistros(selectorPestana.value);
    });
}

async function actualizarTabla() {

    tablaModal.innerHTML = "";

    let url = "";
    const claveCache = pestañaActual === "eventos"
        ? "registros-eventos"
        : "registros-mediciones";

    if (pestañaActual === "eventos") {

        url = "/api/eventos";

    } else {

        url = "/api/mediciones";

    }

    let datos;

    try {

        const respuesta = await fetch(url);
        if (!respuesta.ok) {
            throw new Error(`La API respondió con estado ${respuesta.status}`);
        }

        datos = await respuesta.json();
        if (!Array.isArray(datos)) {
            throw new Error("La API no devolvió una lista de registros");
        }

        localStorage.setItem(claveCache, JSON.stringify(datos));

    } catch (error) {

        console.error("Error cargando registros desde la API:", error);

        try {
            datos = JSON.parse(localStorage.getItem(claveCache) || "[]");
        } catch (errorCache) {
            console.error("Error leyendo registros guardados localmente:", errorCache);
            datos = [];
        }

        if (!Array.isArray(datos) || datos.length === 0) {
            tablaModal.innerHTML = `
                <tr>
                    <td colspan="3">No hay registros disponibles en este momento.</td>
                </tr>
            `;
            return;
        }
    }

let datosFiltrados = datos;

if (pestañaActual !== "eventos" && filtroActual !== "TODOS") {
    datosFiltrados = datos.filter((registro) => {
        const estadoRegistro = pestañaActual === "tempagua"
            ? determinarEstadoTemperaturaAgua(registro.tempAgua)
            : registro.estado;
        return estadoRegistro === filtroActual;
    });
}

        if (pestañaActual === "ph") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.ph}</td>
    <td>${registro.estado}</td>
`;

if (registro.estado === "OPTIMO") {

    fila.style.backgroundColor = "rgba(0,255,0,0.15)";

}
else if (registro.estado === "ACEPTABLE") {

    fila.style.backgroundColor = "rgba(255,255,0,0.15)";

}
else if (registro.estado === "PELIGRO") {

    fila.style.backgroundColor = "rgba(255,0,0,0.15)";

}

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "voltaje") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.voltaje} V</td>
    <td>${registro.estado}</td>
`;

if (registro.estado === "OPTIMO") {

    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

} else if (registro.estado === "ACEPTABLE") {

    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

} else if (registro.estado === "PELIGRO") {

    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

}

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "ec") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.ec} mS/cm</td>
    <td>${registro.estado}</td>
`;

                if (registro.estado === "OPTIMO") {

                    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

                } else if (registro.estado === "ACEPTABLE") {

                    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

                } else if (registro.estado === "PELIGRO") {

                    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

                }

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "tempagua") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");
                const estadoTemperatura = determinarEstadoTemperaturaAgua(registro.tempAgua);

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.tempAgua} °C</td>
    <td>${estadoTemperatura}</td>
`;

                if (estadoTemperatura === "OPTIMO") {

                    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

                } else if (estadoTemperatura === "ACEPTABLE") {

                    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

                } else if (estadoTemperatura === "PELIGRO") {

                    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

                }

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "tempamb") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.tempAmbiente} °C</td>
    <td>${registro.estado}</td>
`;

                if (registro.estado === "OPTIMO") {

                    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

                } else if (registro.estado === "ACEPTABLE") {

                    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

                } else if (registro.estado === "PELIGRO") {

                    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

                }

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "humedad") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.humedad} %</td>
    <td>${registro.estado}</td>
`;

                if (registro.estado === "OPTIMO") {

                    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

                } else if (registro.estado === "ACEPTABLE") {

                    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

                } else if (registro.estado === "PELIGRO") {

                    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

                }

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "nivelagua") {

            datosFiltrados.forEach(registro => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
    <td>${registro.fecha} ${registro.hora}</td>
    <td>${registro.nivel} %</td>
    <td>${registro.estado}</td>
`;

                if (registro.estado === "OPTIMO") {

                    fila.style.backgroundColor = "rgba(0,255,0,0.12)";

                } else if (registro.estado === "ACEPTABLE") {

                    fila.style.backgroundColor = "rgba(255,255,0,0.12)";

                } else if (registro.estado === "PELIGRO") {

                    fila.style.backgroundColor = "rgba(255,0,0,0.12)";

                }

                tablaModal.appendChild(fila);

            });

        }

        if (pestañaActual === "eventos") {

            tablaEncabezado.innerHTML = `
                <tr>
                    <th>Fecha y hora</th>
                    <th>Valor</th>
                </tr>
            `;

            datosFiltrados.forEach(evento => {

                const fila = document.createElement("tr");

                fila.innerHTML = `
                    <td>${evento.fecha} ${evento.hora}</td>
                    <td>${evento.evento}</td>
                `;

                tablaModal.appendChild(fila);

            });

        } else {
            tablaEncabezado.innerHTML = `
                <tr>
                    <th>Fecha y hora</th>
                    <th>Valor</th>
                    <th>Estado</th>
                </tr>
            `;
        }

}

document.querySelectorAll(".filtro").forEach(btn=>{

    btn.onclick=()=>{

        document.querySelector(".filtro.active").classList.remove("active");

        btn.classList.add("active");

        filtroActual = btn.dataset.filtro;

        actualizarTabla();

    }

});

socket.on('medicionGuardada', (data) => {
    // Cuando el servidor confirma que la medición fue guardada,
    // refrescamos la tabla del modal para mostrarla.
    try {
        actualizarTabla();

        // También insertar la fila en la tabla principal (`tablaLogs`)
        try {
            const filaPrincipal = document.createElement('tr');

            const phVal = Number(data.ph);
            const voltVal = Number(data.voltaje);
            const ecVal = Number(data.ec);
            const tAguaVal = Number(data.tempAgua);
            const tAmbVal = Number(data.tempAmbiente);
            const nivelVal = Number(data.nivel);
            const nivelTextoRegistro = obtenerEstadoNivelAgua(data.nivel);

            filaPrincipal.innerHTML = `
                <td>${data.fecha} ${data.hora}</td>
                <td>${isNaN(phVal) ? '--' : phVal.toFixed(2)}</td>
                <td>${isNaN(voltVal) ? '--' : voltVal.toFixed(2) + ' V'}</td>
                <td>${isNaN(ecVal) ? '--' : ecVal.toFixed(2) + ' mS/cm'}</td>
                <td>${isNaN(tAguaVal) ? '--' : tAguaVal.toFixed(1) + ' °C'}</td>
                <td>${isNaN(tAmbVal) ? '--' : tAmbVal.toFixed(1) + ' °C'}</td>
                <td>${nivelTextoRegistro}</td>
            `;

            if (tablaLogs) {
                tablaLogs.prepend(filaPrincipal);

                while (tablaLogs.rows.length > 100) {
                    tablaLogs.deleteRow(100);
                }
            }

        } catch (e) {
            console.error('Error insertando fila en tabla principal:', e);
        }
    } catch (e) {
        console.error('Error al actualizar tabla tras medicionGuardada:', e);
    }
});
 
// ==========================================
// SISTEMA DE NOTIFICACIONES TIPO TOAST
// ==========================================

const notificacionesMostradas = new Map();
let contadorNotificaciones = 0;

function convertirClavePublica(clave) {
    const relleno = "=".repeat((4 - clave.length % 4) % 4);
    const base64 = (clave + relleno).replace(/-/g, "+").replace(/_/g, "/");
    const datos = atob(base64);
    return Uint8Array.from([...datos].map((caracter) => caracter.charCodeAt(0)));
}

async function limpiarRegistracionesPushViejas() {
    if (!("serviceWorker" in navigator)) return false;

    try {
        const registros = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registros.map((registro) => registro.unregister()));
        return true;
    } catch (error) {
        console.warn("No se pudieron limpiar los Service Workers antiguos:", error);
        return false;
    }
}

window.activarNotificacionesPush = async function() {
    if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        return { ok: false, motivo: "unsupported" };
    }

    const permiso = Notification.permission === "default"
        ? await Notification.requestPermission()
        : Notification.permission;

    if (permiso !== "granted") {
        return { ok: false, motivo: permiso };
    }

    try {
        let registro = await navigator.serviceWorker.getRegistration("/service-worker.js");
        if (!registro) {
            registro = await navigator.serviceWorker.register("/service-worker.js");
        }

        await navigator.serviceWorker.ready;

        const respuestaClave = await fetch("/api/push/public-key");
        if (!respuestaClave.ok) {
            return { ok: false, motivo: "vapid_missing" };
        }

        const { publicKey } = await respuestaClave.json();
        const applicationServerKey = convertirClavePublica(publicKey);

        let suscripcion = await registro.pushManager.getSubscription();

        if (!suscripcion) {
            try {
                suscripcion = await registro.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey
                });
            } catch (error) {
                console.warn("Subscribe falló, limpiando SW viejo y reintentando:", error);
                await limpiarRegistracionesPushViejas();
                const registroNuevo = await navigator.serviceWorker.register("/service-worker.js");
                await navigator.serviceWorker.ready;
                suscripcion = await registroNuevo.pushManager.subscribe({
                    userVisibleOnly: true,
                    applicationServerKey
                });
            }
        }

        const respuestaSuscripcion = await fetch("/api/push/subscribe", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(suscripcion)
        });

        if (!respuestaSuscripcion.ok) {
            return { ok: false, motivo: "subscribe_failed" };
        }

        return { ok: true };
    } catch (error) {
        console.error("No se pudo activar Push:", error);
        return { ok: false, motivo: "error" };
    }
};

function crearElementoNotificacion(alerta) {
    const div = document.createElement("div");
    div.className = `notificacion notificacion-${alerta.nivel}`;
    div.setAttribute("data-alerta-id", alerta.key);

    const tipo = alerta.nivel === "danger" ? "ALERTA" : alerta.nivel === "warning" ? "ADVERTENCIA" : "RECUPERADO";

    div.innerHTML = `
        <div class="notificacion-contenido">
            <div class="notificacion-icono">${alerta.icono}</div>
            <div class="notificacion-cuerpo">
                <div class="notificacion-tipo">${tipo}</div>
                <div class="notificacion-mensaje">${alerta.etiqueta}</div>
                <div class="notificacion-valor">${alerta.valor}</div>
            </div>
        </div>
        <button class="notificacion-close" aria-label="Cerrar notificación">&times;</button>
    `;

    const btnClose = div.querySelector(".notificacion-close");
    btnClose.addEventListener("click", () => {
        div.classList.add("notificacion-salida");
        setTimeout(() => {
            div.remove();
        }, 300);
    });

    return div;
}

function mostrarNotificacion(alerta) {
    // Respetar el mute global
    if (notificacionesMuteadas) return;
    
    const contenedor = document.getElementById("contenedor-notificaciones");
    if (!contenedor) return;

    const elemento = crearElementoNotificacion(alerta);
    contenedor.appendChild(elemento);

    setTimeout(() => {
        elemento.classList.add("notificacion-entrada");
    }, 10);

    setTimeout(() => {
        if (elemento.parentNode) {
            elemento.classList.add("notificacion-salida");
            setTimeout(() => {
                elemento.remove();
            }, 300);
        }
    }, 6000);
}

function debeGenararNotificacion(key, nivel, alertaAnterior) {
    // NO mostrar notificación si no hay alerta nueva
    if (!alertaAnterior && !nivel) {
        return false;
    }

    // Si es la primera vez que aparece (sin alerta anterior)
    if (!alertaAnterior && nivel) {
        return true;
    }

    // Si cambió de nivel (de warning a danger o de danger a warning)
    if (alertaAnterior && nivel && alertaAnterior !== nivel) {
        return true;
    }

    // Si se recuperó (había alerta y ahora no)
    if (alertaAnterior && !nivel) {
        return true;
    }

    // Si sigue siendo el mismo nivel, NO mostrar notificación
    return false;
}

window.mostrarNotificacionAlerta = function(alerta, esRecuperacion = false) {
    if (!alerta) return;

    const nivel = esRecuperacion ? "success" : alerta.nivel;
    
    // Aplicar filtro de alertas a las notificaciones
    if (typeof filtroAlertas !== "undefined") {
        if (filtroAlertas !== "todos" && filtroAlertas !== nivel) {
            return; // No mostrar notificacion si esta filtrada
        }
    }

    const notificacionParaMostrar = {
        key: alerta.key,
        nivel: nivel,
        icono: esRecuperacion ? "✅" : alerta.icono,
        etiqueta: alerta.label,
        valor: esRecuperacion ? alerta.label + " normalizado" : alerta.mensaje
    };

    mostrarNotificacion(notificacionParaMostrar);
};

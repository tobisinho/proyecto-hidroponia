// ==========================================
// SISTEMA DE NOTIFICACIONES TIPO TOAST
// ==========================================

const notificacionesMostradas = new Map();
let contadorNotificaciones = 0;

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

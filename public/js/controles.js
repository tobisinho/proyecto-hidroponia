const botonesControl = Array.from(document.querySelectorAll(".device-toggle"));
const controlNotice = document.getElementById("controlNotice");
const estadosDispositivos = {
    bomba: false,
    luz: false
};

const claveControlAlmacenada = "hidroponiaControlToken";
let claveControl = localStorage.getItem(claveControlAlmacenada);
let controlDisponible = false;
let solicitudPendiente = false;

function mostrarEstados(estados) {
    ["bomba", "luz"].forEach((dispositivo) => {
        estadosDispositivos[dispositivo] = estados[dispositivo];
        const encendido = estadosDispositivos[dispositivo];
        const boton = botonesControl.find((item) => item.dataset.dispositivo === dispositivo);
        const etiquetaEstado = document.getElementById(
            dispositivo === "bomba" ? "estadoBomba" : "estadoLuz"
        );

        boton.setAttribute("aria-pressed", String(encendido));
        boton.textContent = encendido ? "Apagar" : "Encender";
        etiquetaEstado.textContent = `Orden: ${encendido ? "encendida" : "apagada"}`;
    });
}

function actualizarBotones() {
    botonesControl.forEach((boton) => {
        boton.disabled = !controlDisponible || solicitudPendiente;
    });
}

async function cargarControles() {
    try {
        const respuesta = await fetch("/api/controles");
        if (!respuesta.ok) {
            throw new Error(`Error del servidor (${respuesta.status}).`);
        }

        const controles = await respuesta.json();
        mostrarEstados(controles);
        controlDisponible = controles.controlDisponible === true;
        controlNotice.textContent = controlDisponible
            ? "Se muestra la última orden del servidor. El ESP32 consulta cada 2 segundos cuando está conectado; el estado físico del relé no se confirma."
            : "El control remoto está deshabilitado: falta configurar CONTROL_TOKEN en el servidor.";
        actualizarBotones();
    } catch (error) {
        controlNotice.textContent = `No se pudo consultar el estado de control: ${error.message}`;
        controlDisponible = false;
        actualizarBotones();
    }
}

async function cambiarEstado(boton) {
    if (!controlDisponible || solicitudPendiente) return;

    if (!claveControl) {
        const claveIngresada = window.prompt("Ingresá la clave de control configurada en el servidor.");
        if (!claveIngresada || !claveIngresada.trim()) return;
        claveControl = claveIngresada.trim();
        localStorage.setItem(claveControlAlmacenada, claveControl);
    }

    const dispositivo = boton.dataset.dispositivo;
    const encendido = !estadosDispositivos[dispositivo];
    solicitudPendiente = true;
    actualizarBotones();
    controlNotice.textContent = "Enviando orden al servidor...";

    try {
        const respuesta = await fetch("/api/controles", {
            method: "POST",
            headers: {
                "Content-Type": "application/json",
                "X-Control-Token": claveControl
            },
            body: JSON.stringify({ dispositivo, encendido })
        });
        const resultado = await respuesta.json();
        if (!respuesta.ok) {
            if (respuesta.status === 401) {
                claveControl = null;
                localStorage.removeItem(claveControlAlmacenada);
            }
            throw new Error(resultado.error || `Error del servidor (${respuesta.status}).`);
        }

        mostrarEstados(resultado);
        controlNotice.textContent =
            "Orden guardada; el ESP32 la consulta periódicamente cuando está conectado. El estado físico del relé no se confirma.";
    } catch (error) {
        controlNotice.textContent = `No se pudo aplicar la orden: ${error.message}`;
    } finally {
        solicitudPendiente = false;
        actualizarBotones();
    }
}

botonesControl.forEach((boton) => {
    boton.addEventListener("click", () => cambiarEstado(boton));
});

if (window.hidroponiaSocket) {
    window.hidroponiaSocket.on("controles", (estados) => {
        mostrarEstados(estados);
        controlNotice.textContent =
            "Órdenes actualizadas desde otra sesión. El estado físico del relé no está confirmado.";
    });
}

cargarControles();

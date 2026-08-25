// ==========================================
// GRÁFICO MULTI-SENSOR
// ==========================================

const labels = [];
const valores = {
    ph: [],
    ec: [],
    tempAgua: [],
    tempAmbiente: [],
    nivel: []
};

const metricConfig = {
    ph: {
        label: "pH",
        borderColor: "#00ff99",
        backgroundColor: "rgba(0,255,153,0.15)",
        min: 0,
        max: 14,
        badge: "#00ff99"
    },
    ec: {
        label: "EC",
        borderColor: "#38bdf8",
        backgroundColor: "rgba(56,189,248,0.15)",
        min: 0,
        max: 5,
        badge: "#38bdf8"
    },
    tempAgua: {
        label: "Temp. Agua",
        borderColor: "#f59e0b",
        backgroundColor: "rgba(245,158,11,0.15)",
        min: 0,
        max: 40,
        badge: "#f59e0b"
    },
    tempAmbiente: {
        label: "Temp. Ambiente",
        borderColor: "#a855f7",
        backgroundColor: "rgba(168,85,247,0.15)",
        min: 0,
        max: 40,
        badge: "#a855f7"
    },
    nivel: {
        label: "Nivel Agua",
        borderColor: "#22c55e",
        backgroundColor: "rgba(34,197,94,0.15)",
        min: 0,
        max: 100,
        badge: "#22c55e"
    }
};

const metricKeys = ["ph", "ec", "tempAgua", "tempAmbiente", "nivel"];
let metricActual = "ph";
const maxPuntosGrafico = 60;
const intervaloRenderGrafico = 5000;
let ultimoRenderGrafico = 0;

const canvas = document.getElementById("grafico");
const ctx = canvas.getContext("2d");

const chart = new Chart(ctx, {
    type: "line",
    data: {
        labels,
        datasets: [{
            label: metricConfig[metricActual].label,
            data: valores[metricActual],
            borderColor: metricConfig[metricActual].borderColor,
            backgroundColor: metricConfig[metricActual].backgroundColor,
            borderWidth: 3,
            fill: true,
            tension: 0.35,
            pointRadius: 0,
            pointHoverRadius: 4
        }]
    },
    options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        scales: {
            x: {
                ticks: {
                    color: "#cccccc"
                },
                grid: {
                    color: "rgba(255,255,255,0.05)"
                }
            },
            y: {
                min: metricConfig[metricActual].min,
                max: metricConfig[metricActual].max,
                ticks: {
                    color: "#cccccc"
                },
                grid: {
                    color: "rgba(255,255,255,0.08)"
                }
            }
        },
        plugins: {
            legend: {
                labels: {
                    color: "white"
                }
            }
        }
    }
});

const chartName = document.getElementById("chartName");
const chartBadge = document.getElementById("chartBadge");
const chartPrev = document.getElementById("chartPrev");
const chartNext = document.getElementById("chartNext");

function actualizarTituloGrafico() {
    const config = metricConfig[metricActual];
    chartName.textContent = config.label;
    chartBadge.style.backgroundColor = config.badge;
}

function cambiarGrafico(tipo) {
    if (!metricConfig[tipo]) {
        return;
    }
    metricActual = tipo;
    const config = metricConfig[metricActual];
    chart.data.datasets[0].label = config.label;
    chart.data.datasets[0].data = valores[metricActual];
    chart.data.datasets[0].borderColor = config.borderColor;
    chart.data.datasets[0].backgroundColor = config.backgroundColor;
    chart.options.scales.y.min = config.min;
    chart.options.scales.y.max = config.max;
    actualizarTituloGrafico();
    chart.update();
}

chartPrev.onclick = () => {
    const currentIndex = metricKeys.indexOf(metricActual);
    const prevIndex = (currentIndex - 1 + metricKeys.length) % metricKeys.length;
    cambiarGrafico(metricKeys[prevIndex]);
};

chartNext.onclick = () => {
    const currentIndex = metricKeys.indexOf(metricActual);
    const nextIndex = (currentIndex + 1) % metricKeys.length;
    cambiarGrafico(metricKeys[nextIndex]);
};

actualizarTituloGrafico();

window.actualizarGrafico = function(datos) {
    const timestamp = new Date().toLocaleTimeString();
    labels.push(timestamp);
    valores.ph.push(Number(datos.ph));
    valores.ec.push(Number(datos.ec));
    valores.tempAgua.push(Number(datos.tempAgua));
    valores.tempAmbiente.push(Number(datos.tempAmbiente));
    valores.nivel.push(Number(datos.nivel));

    if (labels.length > maxPuntosGrafico) {
        labels.shift();
        metricKeys.forEach(key => valores[key].shift());
    }

    const ahora = Date.now();
    if (ahora - ultimoRenderGrafico < intervaloRenderGrafico) {
        return;
    }

    ultimoRenderGrafico = ahora;
    chart.data.labels = labels;
    chart.data.datasets[0].data = valores[metricActual];
    chart.update();
};
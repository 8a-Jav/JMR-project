/**
 * Lógica de navegación SPA para el Panel de Administración
 * Conecta las 5 pantallas y sincroniza la barra inferior y accesos rápidos.
 */
function navigateTo(screenId) {
    // 1. Ocultar todas las pantallas
    const screens = document.querySelectorAll('.screen');
    screens.forEach(screen => screen.classList.remove('active'));

    // 2. Mostrar la pantalla seleccionada
    const targetScreen = document.getElementById(screenId);
    if (targetScreen) {
        targetScreen.classList.add('active');
    }

    // 3. Actualizar el estado activo en la barra de navegación inferior
    const navItems = document.querySelectorAll('.nav-item');
    navItems.forEach(item => {
        if (item.getAttribute('data-target') === screenId) {
            item.classList.add('active');
        } else {
            item.classList.remove('active');
        }
    });

    // 4. Regresar suavemente al inicio de la vista al cambiar de módulo
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

// Opcional: inicializar listeners de forma limpia al cargar el DOM
document.addEventListener('DOMContentLoaded', () => {
    const navButtons = document.querySelectorAll('.nav-item[data-target]');
    navButtons.forEach(button => {
        button.addEventListener('click', () => {
            const target = button.getAttribute('data-target');
            if (target) {
                navigateTo(target);
            }
        });
    });
});
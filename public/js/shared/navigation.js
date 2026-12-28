
document.addEventListener('DOMContentLoaded', () => {

    function navigateTo(screenId) {
        // Ocultar todas las pantallas
        const screens = document.querySelectorAll('.screen');
        screens.forEach(screen => {
            screen.classList.remove('active');
        });

        // Mostrar la pantalla seleccionada
        const targetScreen = document.getElementById(screenId);

        if (!targetScreen) {
            console.error(`Screen not found: ${screenId}`);
            return;
        }

        targetScreen.classList.add('active');

        // Actualizar navegación inferior
        const navItems = document.querySelectorAll('.nav-item');

        navItems.forEach(item => {
            item.classList.toggle(
                'active',
                item.dataset.target === screenId
            );
        });

        window.scrollTo({
            top: 0,
            behavior: 'smooth'
        });
    }

    // Delegación de eventos para navegación y accesos rápidos
    document.addEventListener('click', (event) => {
        const navigationElement = event.target.closest('[data-target]');

        if (!navigationElement) return;

        const screenId = navigationElement.dataset.target;

        navigateTo(screenId);
    });

});
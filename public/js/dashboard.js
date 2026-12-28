
document.addEventListener('DOMContentLoaded', () => {
    const requiredRole = document.body.dataset.requiredRole;

    // Elementos del perfil
    const fullNameElement = document.getElementById('user-full-name');
    const usernameElement = document.getElementById('user-username');
    const roleElement = document.getElementById('user-role');
    const messageElement = document.getElementById('dashboard-message');
    const logoutButton = document.getElementById('logout-button');

    // Elementos del dashboard
    const activeUsersElement = document.getElementById('kpi-active-users');
    const unitsTodayElement = document.getElementById('kpi-units-today');

    // Formulario de producción
    const productionForm = document.getElementById(
        'dashboard-production-form'
    );
    const palletTypeSelect = document.getElementById(
        'dashboard-pallet-type'
    );
    const quantityInput = document.getElementById(
        'dashboard-production-quantity'
    );
    const productionMessage = document.getElementById(
        'dashboard-production-message'
    );
    const productionSubmit = document.getElementById(
        'dashboard-production-submit'
    );

    function showMessage(text) {
        if (!messageElement) return;

        messageElement.textContent = text;
        messageElement.hidden = false;
    }

    function showProductionMessage(text, isError = false) {
        if (!productionMessage) return;

        productionMessage.textContent = text;
        productionMessage.hidden = false;
        productionMessage.dataset.type = isError ? 'error' : 'success';
    }

    function redirectByRole(role) {
        if (role === 'admin') {
            window.location.replace('/admin.html');
        } else if (role === 'worker') {
            window.location.replace('/worker.html');
        } else {
            window.location.replace('/');
        }
    }

    async function loadSession() {
        try {
            const response = await fetch('/api/auth/me', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if (response.status === 401) {
                window.location.replace('/');
                return;
            }

            if (!response.ok) {
                throw new Error('Cannot get session');
            }

            const data = await response.json();
            const user = data.user;

            if (!user || !['admin', 'worker'].includes(user.role)) {
                window.location.replace('/');
                return;
            }

            if (user.role !== requiredRole) {
                redirectByRole(user.role);
                return;
            }

            if (fullNameElement) {
                fullNameElement.textContent = user.fullName;
            }

            if (usernameElement) {
                usernameElement.textContent = user.username;
            }

            if (roleElement) {
                roleElement.textContent =
                    user.role === 'admin' ? 'Administrator' : 'Worker';
            }

            // Las funciones adicionales pertenecen al dashboard admin.
            if (user.role === 'admin') {
                await loadDashboardStats();
                await loadPalletTypes();
            }

        } catch (error) {
            console.error('Error loading session:', error);
            showMessage('Cannot verify session');
        }
    }

    async function loadDashboardStats() {
        try {
            const response = await fetch('/api/admin/dashboard', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if (!response.ok) {
                throw new Error('Cannot load dashboard statistics');
            }

            const data = await response.json();

            if (activeUsersElement) {
                activeUsersElement.textContent =
                    Number(data.stats.activeUsers).toLocaleString();
            }

            if (unitsTodayElement) {
                unitsTodayElement.textContent =
                    Number(data.stats.unitsToday).toLocaleString();
            }

        } catch (error) {
            console.error('Error loading dashboard statistics:', error);

            if (activeUsersElement) {
                activeUsersElement.textContent = '--';
            }

            if (unitsTodayElement) {
                unitsTodayElement.textContent = '--';
            }
        }
    }

    async function loadPalletTypes() {
        if (!palletTypeSelect) return;

        try {
            const response = await fetch('/api/admin/pallet-types', {
                method: 'GET',
                credentials: 'same-origin'
            });

            if (!response.ok) {
                throw new Error('Cannot load pallet types');
            }

            const data = await response.json();

            palletTypeSelect.innerHTML =
                '<option value="">Select a pallet type</option>';

            const activeTypes = data.palletTypes.filter(
                type => Number(type.isActive) === 1
            );

            activeTypes.forEach(type => {
                const option = document.createElement('option');

                option.value = type.id;
                option.textContent = `${type.code} - ${type.name}`;

                palletTypeSelect.appendChild(option);
            });

            if (activeTypes.length === 0) {
                palletTypeSelect.innerHTML =
                    '<option value="">No active pallet types</option>';
            }

        } catch (error) {
            console.error('Error loading pallet types:', error);

            palletTypeSelect.innerHTML =
                '<option value="">Cannot load pallet types</option>';
        }
    }

    async function registerProduction(event) {
        event.preventDefault();

        if (!productionForm) return;

        const palletTypeId = palletTypeSelect.value;
        const quantity = Number(quantityInput.value);

        if (!palletTypeId) {
            showProductionMessage('Select a pallet type.', true);
            return;
        }

        if (
            !Number.isInteger(quantity) ||
            quantity <= 0 ||
            quantity > 4294967295
        ) {
            showProductionMessage(
                'Enter a valid positive quantity.',
                true
            );
            return;
        }

        productionSubmit.disabled = true;
        productionSubmit.textContent = 'Registering...';

        try {
            const response = await fetch('/api/production', {
                method: 'POST',
                credentials: 'same-origin',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    clientEventId: crypto.randomUUID(),
                    palletTypeId,
                    quantity
                })
            });

            const data = await response.json();

            if (!response.ok) {
                throw new Error(
                    data.error || 'Cannot register production'
                );
            }

            showProductionMessage(
                `Production registered successfully. Record ID: ${data.production.id}`
            );

            productionForm.reset();

            // Actualizar los indicadores después del registro.
            // Actualizar los indicadores del dashboard.
            await loadDashboardStats();

            // Notificar a los módulos de producción y auditoría.
            window.dispatchEvent(
                new CustomEvent('production:registered', {
                    detail: {
                        productionId: data.production.id
                    }
                })
            );

        } catch (error) {
            console.error('Error registering production:', error);

            showProductionMessage(error.message, true);

        } finally {
            productionSubmit.disabled = false;
            productionSubmit.textContent = 'Register production';
        }
    }

    // Registro de producción
    if (productionForm) {
        productionForm.addEventListener('submit', registerProduction);
    }

    // Cierre de sesión
    if (logoutButton) {
        logoutButton.addEventListener('click', async () => {
            logoutButton.disabled = true;
            logoutButton.textContent = 'Closing session...';

            try {
                const response = await fetch('/api/auth/logout', {
                    method: 'POST',
                    credentials: 'same-origin'
                });

                if (!response.ok) {
                    throw new Error('Server could not close session');
                }

                window.location.replace('/');

            } catch (error) {
                console.error('Error while logout:', error);

                showMessage('Cannot logout, try again later');

                logoutButton.disabled = false;
                logoutButton.textContent = 'Logout';
            }
        });
    }

    loadSession();
});

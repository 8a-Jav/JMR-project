document.addEventListener('DOMContentLoaded', () => {
    const usersList = document.getElementById('users-list');
    const usersMessage = document.getElementById('users-message');
    const searchInput = document.getElementById('search-users-input');
    const filterTabs = document.getElementById('users-filter-tabs');

    const refreshUsersButton = document.getElementById('refresh-users-button');

    const createUserForm = document.getElementById('create-user-form');
    const createUserButton = document.getElementById('create-user-button');
    const createUserMessage = document.getElementById('create-user-message');

    let allUsers = [];
    let currentFilter = 'all';
    let currentQuery = '';

    function showMessage(element, message) {
        if (!element) return;
        element.textContent = message;
        element.hidden = false;
    }

    function clearMessage(element) {
        if (!element) return;
        element.textContent = '';
        element.hidden = true;
    }

    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            credentials: 'same-origin',
            headers: {
                ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                ...options.headers
            }
        });

        let data = {};
        try {
            data = await response.json();
        } catch {
            // Respuesta sin cuerpo JSON
        }

        if (response.status === 401) {
            window.location.replace('/');
            throw new Error('Your session has expired');
        }
        if (response.status === 403) {
            throw new Error("You don't have permission to perform this action");
        }
        if (!response.ok) {
            throw new Error(data.error || data.message || 'An unexpected error occurred');
        }
        return data;
    }

    function createUserCard(user) {
        const isActive = user.isActive === true || Number(user.isActive) === 1;

        const card = document.createElement('article');
        card.className = 'white-card user-card flex-between';

        const info = document.createElement('div');
        info.className = 'user-card-info';

        const nameEl = document.createElement('h3');
        nameEl.className = 'user-card-name';
        nameEl.textContent = user.fullName;

        const usernameEl = document.createElement('p');
        usernameEl.className = 'user-card-username';
        usernameEl.textContent = user.username;

        const roleEl = document.createElement('p');
        roleEl.className = 'user-card-role';
        roleEl.textContent = user.role === 'admin' ? 'Administrator' : 'Worker';

        info.append(nameEl, usernameEl, roleEl);

        const actions = document.createElement('div');
        actions.className = 'user-card-actions';

        const statusPill = document.createElement('span');
        statusPill.className = `pill ${isActive ? 'pill-green' : 'pill-red'}`;
        statusPill.textContent = isActive ? 'Active' : 'Inactive';

        const actionButton = document.createElement('button');
        actionButton.type = 'button';
        actionButton.className = `btn-action-sm user-status-button ${isActive ? 'btn-deactivate' : 'btn-activate'}`;
        actionButton.textContent = isActive ? 'Deactivate' : 'Activate';

        actionButton.addEventListener('click', () => {
            changeUserStatus(user, !isActive, actionButton);
        });

        actions.append(statusPill, actionButton);
        card.append(info, actions);

        return card;
    }

    function renderUsers() {
        usersList.replaceChildren();

        const query = currentQuery.trim().toLowerCase();

        const filtered = allUsers.filter((user) => {
            const isActive = user.isActive === true || Number(user.isActive) === 1;

            if (currentFilter === 'active' && !isActive) return false;
            if (currentFilter === 'inactive' && isActive) return false;

            if (query) {
                const haystack = `${user.fullName || ''} ${user.username || ''} ${user.role || ''}`.toLowerCase();
                if (!haystack.includes(query)) return false;
            }

            return true;
        });

        if (allUsers.length === 0) {
            showMessage(usersMessage, 'No users registered');
            return;
        }

        if (filtered.length === 0) {
            showMessage(usersMessage, 'No users match the current filter');
            return;
        }

        clearMessage(usersMessage);

        const fragment = document.createDocumentFragment();
        filtered.forEach((user) => {
            fragment.appendChild(createUserCard(user));
        });
        usersList.appendChild(fragment);
    }

    async function loadUsers() {
        refreshUsersButton.disabled = true;
        showMessage(usersMessage, 'Loading users...');
        usersList.replaceChildren();

        try {
            const data = await apiRequest('/api/admin/users');

            if (!Array.isArray(data.users)) {
                throw new Error('Invalid user list received from server.');
            }

            allUsers = data.users;
            renderUsers();
        } catch (error) {
            console.error('Error loading users:', error);
            showMessage(usersMessage, error.message);
        } finally {
            refreshUsersButton.disabled = false;
        }
    }

    async function changeUserStatus(user, newStatus, button) {
        const action = newStatus ? 'activate' : 'deactivate';
        const confirmation = confirm(`Are you sure you want to ${action} ${user.username}?`);
        if (!confirmation) {
            return;
        }

        button.disabled = true;
        try {
            await apiRequest(`/api/admin/users/${encodeURIComponent(user.id)}/status`, {
                method: 'PATCH',
                body: JSON.stringify({ isActive: newStatus })
            });
            await loadUsers();
        } catch (error) {
            console.error('Error changing user status:', error);
            showMessage(usersMessage, error.message);
            button.disabled = false;
        }
    }

    createUserForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearMessage(createUserMessage);

        createUserButton.disabled = true;
        createUserButton.textContent = 'Creating account...';

        const formData = new FormData(createUserForm);
        const userData = {
            fullName: formData.get('fullName'),
            username: formData.get('username'),
            password: formData.get('password'),
            role: formData.get('role')
        };

        try {
            const data = await apiRequest('/api/admin/users', {
                method: 'POST',
                body: JSON.stringify(userData)
            });
            showMessage(createUserMessage, data.message || 'User created successfully');
            createUserForm.reset();
            await loadUsers();
        } catch (error) {
            console.error('Error creating user:', error);
            showMessage(createUserMessage, error.message);
        } finally {
            createUserButton.disabled = false;
            createUserButton.textContent = 'Create account';
        }
    });

    if (searchInput) {
        searchInput.addEventListener('input', (event) => {
            currentQuery = event.target.value;
            renderUsers();
        });
    }

    if (filterTabs) {
        filterTabs.addEventListener('click', (event) => {
            const tab = event.target.closest('[data-filter]');
            if (!tab) return;

            filterTabs.querySelectorAll('[data-filter]').forEach((btn) => {
                btn.classList.remove('active-tab');
            });
            tab.classList.add('active-tab');
            currentFilter = tab.dataset.filter;
            renderUsers();
        });
    }

    refreshUsersButton.addEventListener('click', loadUsers);
    loadUsers();
});
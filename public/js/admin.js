document.addEventListener('DOMContentLoaded', () =>{
    const usersTableBody = document.getElementById('users-table-body');
    const usersMessage = document.getElementById('users-message');

    const refreshUsersButton = document.getElementById('refresh-users-button');

    const createUserForm = document.getElementById('create-user-form');
    const createUserButton = document.getElementById('create-user-button');
    const createUserMessage = document.getElementById('create-user-message');

    function showMessage(element, message){
        element.textContent = message
        element.hidden = false;
    }

    function clearMessage(element){
        element.textContent = '';
        element.hidden = true;
    }

    async function apiRequest(url, options = {}) {
        const response = await fetch(url, {
            ...options,
            credentials: 'same-origin',
            headers: {
                ...(options.body ? {'Content-Type': 'application/json'}:{}),
                ...options.headers
            }
        });
        let data = {};
        try {
            data = await response.json()
        } catch {
            
        }
        if (response.status ===  401){
            window.location.replace('/');
            throw new Error('Your session has expired');
        }
        if (response.status === 403){
            throw new Error('You dont have permission to perform this action');
        }
        if (!response.ok){
            throw new Error(data.error || data.message || "An unexpected error occured");
        }
        return data;
    }
    function createTableCell(value) {
        const cell = document.createElement('td');
        cell.textContent = value;
        return cell;
    }

    function createUserRow(user){
        const row = document.createElement('tr');
        const isActive = user.isActive ===true || Number(user.isActive) === 1;

        row.appendChild(createTableCell(user.fullName));
        row.appendChild(createTableCell(user.username));

        row.appendChild(
            createTableCell(
                user.role === 'admin' ? 'Administrator' : 'Worker'
            )
        );
        const statusCell = document.createElement('td');
        statusCell.textContent = isActive ? 'Active' : 'Inactive';
        statusCell.classList.add(isActive ? 'status-active' : 'status-inactive');

        row.appendChild(statusCell);
        const actionsCell = document.createElement('td');
        const actionButton = document.createElement('button');
        actionButton.type = 'button';
        actionButton.textContent = isActive ? 'Deactivate' : 'Activate';

        actionButton.classList.add('user-status-button');

        actionButton.addEventListener('click', () =>{
            changeUserStatus(user, !isActive, actionButton);
        });
        actionsCell.appendChild(actionButton);
        row.appendChild(actionsCell);
        return row;
    }

    async function loadUsers() {
        refreshUsersButton.disabled = true;

        showMessage(usersMessage, 'Loading users..');
        usersTableBody.replaceChildren();

        try {
            const data = await apiRequest('/api/admin/users');

            if (!Array.isArray(data.users)){
                throw new Error('Invalid user list received from server.');
            }

            if(data.users.length === 0) {
                showMessage(usersMessage, 'No users Registered');
                return;
            }

            const fragment =document.createDocumentFragment();
            data.users.forEach(user => {
                fragment.appendChild(createUserRow(user));
            }); 
            usersTableBody.appendChild(fragment);
            clearMessage(usersMessage);
        } catch (error) {
            console.error('Error loading users:', error);
            showMessage(usersMessage, error.message);
        } finally{
            refreshUsersButton.disabled= false;
        }
    }

    async function changeUserStatus(user, newStatus, button) {
        const action = newStatus ? 'activate' : 'deactivate';
        const confirmation = confirm(
            `Are you sure you want to ${action} ${user.username}?`
        );
        if (!confirmation){
            return;
        }
        button.disabled = true;
        try {
            await apiRequest(`/api/admin/users/${encodeURIComponent(user.id)}/status`,{
                method: 'PATCH',
                body: JSON.stringify({
                    isActive: newStatus
                })
            });
            await loadUsers();
        } catch (error) {
           console.error('Error chabging user status:', error);
           showMessage(usersMessage, error.message);
           button.disabled = false; 
        }
    }

    createUserForm.addEventListener('submit', async (event) =>{
        event.preventDefault();
        clearMessage(createUserMessage);

        createUserButton.disabled = true;
        createUserButton.textContent = 'Creating account...';
        const formData = new FormData(createUserForm);
        const userData ={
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
            showMessage(
                createUserMessage,
                data.message || 'User created succesfully'
            );
            createUserForm.reset();
            await loadUsers();
        } catch (error) {
            console.error("Error creating user: ", error);
            showMessage(createUserMessage, error.message);
        } finally{
            createUserButton.disabled = false;
            createUserButton.textContent = 'Create account';
        }
    });
    refreshUsersButton.addEventListener('click', loadUsers);
    loadUsers();
});
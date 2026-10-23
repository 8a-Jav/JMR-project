document.addEventListener('DOMContentLoaded', () => {
    const form = document.querySelector('form');

    form.addEventListener('submit', (e) =>{
        e.preventDefault();

        const name = document.getElementById('name').value;
        const password = document.getElementById('password').value;

        console.log('Name:', name, 'Password:', password);
    })
})
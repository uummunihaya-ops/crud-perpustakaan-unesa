const express = require('express');
const session = require('express-session');
const flash = require('connect-flash');
const path = require('path');

const bukuRoutes = require('./routes/buku');
const peminjamanRoutes = require('./routes/peminjaman');

const app = express();

app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

app.use(express.static(path.join(__dirname, 'public')));
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: 'ganti-dengan-kunci-rahasia',
    resave: false,
    saveUninitialized: false
}));
app.use(flash());

app.use((req, res, next) => {
    res.locals.flash = {
        success: req.flash('success'),
        danger: req.flash('danger'),
        warning: req.flash('warning')
    };
    next();
});

app.use('/buku', bukuRoutes);
app.use('/peminjaman', peminjamanRoutes);

app.get('/', (req, res) => {
    res.redirect('/buku');
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
});
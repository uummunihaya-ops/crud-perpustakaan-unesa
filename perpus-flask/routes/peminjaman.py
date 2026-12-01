from datetime import date, datetime
from flask import Blueprint, flash, redirect, render_template, request, url_for
from db import get_db

bp = Blueprint('peminjaman', __name__, url_prefix='/peminjaman')


@bp.route('/')
def index():
    status = request.args.get('status', '')
    db = get_db()

    sql = """SELECT p.id_pinjam, a.nama, b.judul, p.tgl_pinjam, p.tgl_kembali, p.status,
             CASE WHEN p.status = 'dipinjam'
                  THEN GREATEST(DATEDIFF(CURDATE(), p.tgl_pinjam) - 7, 0)
                  ELSE 0 END AS hari_terlambat
             FROM peminjaman p
             INNER JOIN anggota a ON a.id_anggota = p.id_anggota
             INNER JOIN buku b ON b.id_buku = p.id_buku"""

    params = []
    if status in ('dipinjam', 'kembali'):
        sql += " WHERE p.status = %s"
        params.append(status)
    sql += " ORDER BY p.tgl_pinjam DESC, p.id_pinjam DESC"

    with db.cursor() as cur:
        cur.execute(sql, params)
        daftar = cur.fetchall()

    return render_template('peminjaman/index.html', daftar=daftar, status=status)


@bp.route('/tambah', methods=['GET', 'POST'])
def tambah():
    data = {'id_anggota': '', 'id_buku': '', 'tgl_pinjam': date.today().isoformat()}
    errors = []
    db = get_db()

    if request.method == 'POST':
        data = {
            'id_anggota': request.form.get('id_anggota', '').strip(),
            'id_buku': request.form.get('id_buku', '').strip(),
            'tgl_pinjam': request.form.get('tgl_pinjam', '').strip(),
        }
        if not data['id_anggota'] or not data['id_buku']:
            errors.append('Anggota dan buku wajib dipilih.')
        try:
            datetime.strptime(data['tgl_pinjam'], '%Y-%m-%d')
        except ValueError:
            errors.append('Tanggal pinjam tidak valid.')

        if not errors:
            try:
                db.begin()
                with db.cursor() as cur:
                    cur.execute("SELECT stok FROM buku WHERE id_buku = %s FOR UPDATE", (data['id_buku'],))
                    row = cur.fetchone()
                    if not row or row['stok'] < 1:
                        raise ValueError('Stok buku habis atau buku tidak ditemukan.')

                    cur.execute(
                        """INSERT INTO peminjaman (id_anggota, id_buku, tgl_pinjam, status)
                           VALUES (%s, %s, %s, 'dipinjam')""",
                        (data['id_anggota'], data['id_buku'], data['tgl_pinjam']),
                    )
                    cur.execute("UPDATE buku SET stok = stok - 1 WHERE id_buku = %s", (data['id_buku'],))

                db.commit()
                flash('Peminjaman berhasil dicatat.', 'success')
                return redirect(url_for('peminjaman.index'))
            except ValueError as e:
                db.rollback()
                errors.append(str(e))
            except Exception:
                db.rollback()
                raise

    with db.cursor() as cur:
        cur.execute("SELECT id_anggota, nama FROM anggota ORDER BY id_anggota")
        anggota = cur.fetchall()
        cur.execute("SELECT id_buku, judul, stok FROM buku WHERE stok > 0 ORDER BY judul")
        buku = cur.fetchall()

    return render_template('peminjaman/tambah.html', data=data, errors=errors, anggota=anggota, buku=buku)


@bp.route('/<int:id_pinjam>/kembalikan', methods=['POST'])
def kembalikan(id_pinjam):
    db = get_db()
    try:
        db.begin()
        with db.cursor() as cur:
            cur.execute("SELECT id_buku, status FROM peminjaman WHERE id_pinjam = %s FOR UPDATE", (id_pinjam,))
            p = cur.fetchone()
            if not p or p['status'] != 'dipinjam':
                raise ValueError('Transaksi tidak ditemukan atau sudah dikembalikan.')

            cur.execute("UPDATE peminjaman SET status = 'kembali', tgl_kembali = CURDATE() WHERE id_pinjam = %s", (id_pinjam,))
            cur.execute("UPDATE buku SET stok = stok + 1 WHERE id_buku = %s", (p['id_buku'],))

        db.commit()
        flash('Buku berhasil dikembalikan.', 'success')
    except ValueError as e:
        db.rollback()
        flash(str(e), 'danger')
    except Exception:
        db.rollback()
        raise

    return redirect(url_for('peminjaman.index'))


@bp.route('/<int:id_pinjam>/hapus', methods=['POST'])
def hapus(id_pinjam):
    db = get_db()
    try:
        db.begin()
        with db.cursor() as cur:
            cur.execute("SELECT id_buku, status FROM peminjaman WHERE id_pinjam = %s FOR UPDATE", (id_pinjam,))
            p = cur.fetchone()
            if not p:
                raise ValueError('Transaksi tidak ditemukan.')

            if p['status'] == 'dipinjam':
                cur.execute("UPDATE buku SET stok = stok + 1 WHERE id_buku = %s", (p['id_buku'],))

            cur.execute("DELETE FROM peminjaman WHERE id_pinjam = %s", (id_pinjam,))

        db.commit()
        flash('Transaksi berhasil dihapus.', 'success')
    except ValueError as e:
        db.rollback()
        flash(str(e), 'danger')
    except Exception:
        db.rollback()
        raise

    return redirect(url_for('peminjaman.index'))
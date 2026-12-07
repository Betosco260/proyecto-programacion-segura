"""Ejemplo: remediar una inyección SQL (amenaza de Tampering/Elevación) usando consultas parametrizadas.

Convención propuesta: imprime un JSON con el resultado; solo biblioteca estándar.
"""
import json
import sqlite3


def buscar_vulnerable(conn, usuario):
    # MAL: concatenar la entrada en el SQL permite inyección ('  OR '1'='1).
    return conn.execute("SELECT id, username FROM users WHERE username = '" + usuario + "'").fetchall()


def buscar_seguro(conn, usuario):
    # BIEN: el valor viaja como parámetro y nunca se interpreta como SQL.
    return conn.execute("SELECT id, username FROM users WHERE username = ?", (usuario,)).fetchall()


def main():
    conn = sqlite3.connect(":memory:")
    conn.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)")
    conn.executemany("INSERT INTO users (username) VALUES (?)", [("ana",), ("beto",)])
    ataque = "x' OR '1'='1"

    filas_vulnerable = len(buscar_vulnerable(conn, ataque))
    filas_seguro = len(buscar_seguro(conn, ataque))
    print(json.dumps({
        "fixed": filas_seguro == 0 and filas_vulnerable > 0,
        "details": f"con concatenación devuelve {filas_vulnerable} filas; parametrizada, {filas_seguro}",
    }))


if __name__ == "__main__":
    main()

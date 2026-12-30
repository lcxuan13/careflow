import os
import pymysql

def connect(database=True):
    args = dict(host=os.getenv('CAREFLOW_DB_HOST', '127.0.0.1'), user=os.getenv('CAREFLOW_DB_USER', 'careflow'),
                password=os.getenv('CAREFLOW_DB_PASSWORD', ''), charset='utf8mb4')
    if database:
        args['database'] = os.getenv('CAREFLOW_DB_NAME', 'careflow4')
    return pymysql.connect(**args)

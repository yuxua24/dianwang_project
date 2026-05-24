import sys
import traceback
from uvicorn import run
import os
import datetime
import sys

# 使用绝对路径创建日志文件
LOG_DIR = os.path.dirname(os.path.abspath(__file__))
LOG_FILE = os.path.join(LOG_DIR, f'server_startup_{datetime.datetime.now().strftime("%Y%m%d_%H%M%S")}.log')

def write_log(message):
    try:
        with open(LOG_FILE, 'a', encoding='utf-8') as f:
            timestamp = datetime.datetime.now().strftime('%Y-%m-%d %H:%M:%S')
            f.write(f'[{timestamp}] {message}\n')
        print(f'日志已写入: {message}')
    except Exception as log_e:
        print(f'写入日志失败: {str(log_e)}')

if __name__ == '__main__':
    try:
        write_log('尝试启动服务器...')
        write_log(f'当前工作目录: {os.getcwd()}')
        write_log(f'Python可执行文件: {sys.executable}')
        run('main:app', host='127.0.0.1', port=8000, reload=True)
    except Exception as e:
        error_msg = f'服务器启动失败: {str(e)}'
        detailed_msg = f'错误详情: {repr(e)}'
        traceback_msg = f'堆栈跟踪:\n{traceback.format_exc()}'
        
        write_log(error_msg)
        write_log(detailed_msg)
        write_log(traceback_msg)
        
        print(error_msg)
        print(detailed_msg)
        sys.exit(1)
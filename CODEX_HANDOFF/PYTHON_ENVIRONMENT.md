# Python environment

PyCharm uses the project-local `.venv\Scripts\python.exe`. Project and module
SDK settings are saved under `.idea/`. Python run configurations should use the
module interpreter so files share the environment without selecting it again.

In PowerShell, invoke `& .\.venv\Scripts\python.exe script.py` from the
repository root. Bare `python` can resolve to a different system installation.
Install dependencies into the project environment.

The environment is excluded from Git. Recreate it when moving to another
machine. Other projects need their own interpreter and package dependencies.

Verified 2026-11-19: both existing script paths resolve to the same interpreter;
Python 3.15.2 starts and both scripts parse. `outputs/create_credentials.py`
also requires `python-docx`, absent in the fresh environment. Scripts were not
executed because they read or generate application artifacts.

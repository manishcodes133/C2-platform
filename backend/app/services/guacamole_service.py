import requests

GUAC_URL = "http://localhost:8080/guacamole"
USERNAME = "guacadmin"
PASSWORD = "guacadmin"


class GuacamoleService:

    @staticmethod
    def get_auth_token():
        r = requests.post(
            f"{GUAC_URL}/api/tokens",
            data={
                "username": USERNAME,
                "password": PASSWORD
            }
        )

        if r.status_code != 200:
            raise Exception("Token failed")

        return r.json()["authToken"]

    @staticmethod
    def get_connections(token):
        r = requests.get(
            f"{GUAC_URL}/api/session/data/mysql/connections",
            params={"token": token}
        )

        if r.status_code != 200:
            raise Exception("Connections fetch failed")

        return r.json()

    @staticmethod
    def get_identifier_by_name(name, token):
        connections = GuacamoleService.get_connections(token)

        for key, value in connections.items():
            if value["name"].lower() == name.lower():
                return key

        raise Exception("Connection not found")

    @staticmethod
    def build_url(identifier, token):
        return f"{GUAC_URL}/#/client/{identifier}?token={token}"
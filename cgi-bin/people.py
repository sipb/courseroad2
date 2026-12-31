#!/usr/bin/python3

from configparser import ConfigParser
from json import dumps, loads
from os import environ, path
from urllib.parse import parse_qs, quote
from urllib.request import Request, urlopen

PEOPLE_URL = "https://mit-people-v3.cloudhub.io/people/v3/people/"
TIMEOUT_SECONDS = 8


def read_credentials():
    c = ConfigParser()
    with open(
        path.join(path.dirname(path.realpath(__file__)), "credentials.ini")
    ) as fp:
        c.read_file(fp)

    return {
        "client_id": c["Credentials"]["ID"],
        "client_secret": c["Credentials"]["Secret"],
    }


def look_up(kerb, credentials):
    # always escape user input (in this case, the kerb) :/
    request = Request(PEOPLE_URL + quote(kerb, safe=""), headers=credentials)
    with urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        data = loads(response.read().decode("utf-8"))

    student = next(
        (a for a in data["item"]["affiliations"] if a["type"] == "student"), None
    )

    if student is None:
        return {"error": "user is not a student"}

    if student["classYear"] == "G":
        return {"error": "user is a graduate student (currently unhandled)"}

    if student["classYear"] == "U":
        return {"error": "user is not in a degree program"}

    return {"year": int(student["classYear"]) - 1}


def respond(query):
    kerb = parse_qs(query).get("kerb", [""])[0]
    if not kerb:
        return {"error": "kerb was not specified"}

    try:
        credentials = read_credentials()
    except Exception:
        return {"error": "could not read credentials"}

    try:
        return look_up(kerb, credentials)
    except Exception:
        return {"error": "could not get user data"}


output = respond(environ.get("QUERY_STRING", ""))
header = "Content-Type: application/json\n\n"
if "error" in output:
    header = "Status: 400 Bad Request\n" + header

print(header)
print(dumps(output))

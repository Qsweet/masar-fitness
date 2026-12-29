"""Caddy JSON builders for the tests in this folder."""

NAME = "city.example"
APPROVED = ["city-web:8080"]
NETWORK = "edge_city"


def route(hosts, handler, **extra):
    return {"match": [{"host": hosts}], "terminal": True,
            "handle": [{"handler": "subroute", "routes": [{"handle": [handler]}]}], **extra}


def proxy(dial="city-web:8080", **extra):
    return {"handler": "reverse_proxy", "upstreams": [{"dial": dial}], **extra}


def redirect(target="https://city.example{http.request.uri}", **extra):
    return {"handler": "static_response", "status_code": 301, "headers": {"Location": [target]}, **extra}


def config(*routes, **top):
    return {"apps": {"http": {"servers": {"srv0": {"listen": [":443"], "routes": list(routes)}}}}, **top}


OWN = route(["club.example", "start.club.example"], proxy("app:3000"))
SITE = [route(["www." + NAME], redirect()), route([NAME], proxy())]

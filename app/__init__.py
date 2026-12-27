from flask import Flask, jsonify, render_template, request

from . import links
from .config import Config
from .db import init_app as register_db
from .db import init_db
from .errors import NotFound, ValidationError
from .ratelimit import RateLimiter


def wants_json():
    if request.path.startswith("/api"):
        return True
    best = request.accept_mimetypes.best
    return best == "application/json" and (
        request.accept_mimetypes[best] > request.accept_mimetypes["text/html"]
    )


def register_errors(app):
    @app.errorhandler(ValidationError)
    def handle_validation(error):
        if wants_json():
            return (
                jsonify({"error": error.message, "field": error.field}),
                error.status,
            )
        return (
            render_template(
                "error.html",
                code=error.status,
                message=error.message,
                hint=error.field,
            ),
            error.status,
        )

    @app.errorhandler(NotFound)
    def handle_not_found(error):
        if wants_json():
            return jsonify({"error": error.message}), 404
        return render_template("error.html", code=404, message=error.message), 404

    @app.errorhandler(404)
    def handle_unknown(error):
        if wants_json():
            return jsonify({"error": "Not found."}), 404
        return (
            render_template(
                "error.html",
                code=404,
                message="Nothing lives at this address.",
            ),
            404,
        )

    @app.errorhandler(500)
    def handle_crash(error):
        if wants_json():
            return jsonify({"error": "Something broke on our side."}), 500
        return (
            render_template(
                "error.html",
                code=500,
                message="Something broke on our side.",
            ),
            500,
        )


def create_app(test_config=None):
    app = Flask(__name__)
    app.config.from_object(Config)
    if test_config:
        app.config.update(test_config)

    app.extensions["qasir_limiter"] = RateLimiter(
        app.config["CREATE_LIMIT"], app.config["CREATE_WINDOW"]
    )
    register_db(app)
    app.register_blueprint(links.bp)
    register_errors(app)

    with app.app_context():
        init_db()

    return app

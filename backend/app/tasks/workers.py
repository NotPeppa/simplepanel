from app.tasks.celery_app import celery_app


@celery_app.task(name="health.ping")
def ping_task():
    return {"ok": True}

// Isolated HTTP gateway test. No real credentials or student records.
import express from "express";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { User } from "../models/User.js";
import { predictionRoutes } from "../routes/predictionRoutes.js";
import mongoose from "mongoose";

const id = String(new mongoose.Types.ObjectId());
process.env.JWT_ACCESS_SECRET = randomUUID();
let role = "student";
User.findById = () => ({ select: () => ({ lean: async () => ({_id:id, role}) }) });
const app = express();
app.use("/api/predictions",predictionRoutes);
const server = app.listen(0,"127.0.0.1");
await once(server,"listening");
const base = "http://127.0.0.1:"+server.address().port+"/api/predictions/";
const headers = {Authorization:"Bearer "+jwt.sign({sub:id},process.env.JWT_ACCESS_SECRET)};
try {
  for (const path of ["health","predict","experimental","history","metrics"]) {
    if (path === "metrics") role = "admin";
    const response = await fetch(base+path,{headers,method:["predict","experimental"].includes(path)?"POST":"GET"});
    assert.equal(response.status,200);
    const body = await response.json();
    if (path==="predict") assert.deepEqual(body.cards.map(c=>c.family),["JEE","MHT"]);
    if (path==="experimental") assert.equal(body.source,"synthetic");
    if (path==="metrics") assert.equal(body.source,"real");
    console.log(path,response.status);
  }
} finally { server.close(); }

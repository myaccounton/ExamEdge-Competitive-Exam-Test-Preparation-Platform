import mongoose from "mongoose";

const PaymentSchema = new mongoose.Schema({
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  orderId: { type: String, required: true },
  paymentId: { type: String, required: true },
  amount: { type: Number, required: true },
  type: { type: String, enum: ["single", "full"], required: true },
  testId: { type: mongoose.Schema.Types.ObjectId, ref: "Test" },
  status: { type: String, enum: ["success", "failed", "pending"], default: "success" }
}, { timestamps: true });

PaymentSchema.index({orderId:1},{unique:true});
PaymentSchema.index({paymentId:1},{unique:true});

const OrderSchema = new mongoose.Schema({
  _id: String,
  userId: {type:mongoose.Schema.Types.ObjectId,required:true,index:true},
  testId: mongoose.Schema.Types.ObjectId,
  type: {type:String,enum:["single","full"],required:true},
  amount: {type:Number,required:true},
  currency: {type:String,enum:["INR"],required:true},
  mode: {type:String,enum:["test","live"],required:true},
  paymentId: String,
  fulfilledAt: Date
},{timestamps:true});
OrderSchema.index({paymentId:1},{unique:true,partialFilterExpression:{paymentId:{$type:"string"}}});
export const PaymentOrder = mongoose.model("PaymentOrder",OrderSchema);

export const Payment = mongoose.model("Payment", PaymentSchema);

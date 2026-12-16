const mongoose = require("mongoose");

const companySchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Company name is required"], trim: true, unique: true, maxlength: 100 },
    industry: { type: String, trim: true, default: "Technology" },
    location: { type: String, trim: true, default: "" },
    website: { type: String, trim: true, default: "" },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Company", companySchema);
